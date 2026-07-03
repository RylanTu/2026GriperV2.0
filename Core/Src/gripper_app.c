/* USER CODE BEGIN Header */
/**
  ******************************************************************************
  * @file    gripper_app.c
  * @brief   Gripper control, strain telemetry and text serial protocol.
  ******************************************************************************
  */
/* USER CODE END Header */

#include "gripper_app.h"
#include "gripper_config.h"
#include "pca9685.h"
#include "strain_adc.h"

#include <stdio.h>
#include <string.h>

#define UART_RX_POLL_TIMEOUT_MS       0U
#define UART_TX_TIMEOUT_MS            50U
#define COMMAND_BUFFER_SIZE           96U

static PCA9685_HandleTypeDef pwm_driver;
static StrainAdc_HandleTypeDef strain_driver;
static UART_HandleTypeDef *app_uart;
static char command_buffer[COMMAND_BUFFER_SIZE];
static uint8_t command_length;
static uint8_t telemetry_enabled = 1U;
static uint32_t last_telemetry_tick;

/* PCA9685 channel order for the eight servos. Change this table when wiring is fixed. */
static const uint8_t servo_pwm_channels[GRIPPER_SERVO_COUNT] = GRIPPER_SERVO_PWM_CHANNELS;
static const uint8_t joint_group_counts[GRIPPER_JOINT_GROUP_COUNT] = GRIPPER_JOINT_GROUP_SERVO_COUNTS;
static const uint8_t joint_group_servos[GRIPPER_JOINT_GROUP_COUNT][GRIPPER_JOINT_GROUP_MAX_SERVOS] =
  GRIPPER_JOINT_GROUP_SERVOS;

static float servo_angles[GRIPPER_SERVO_COUNT];

static void GripperApp_SendText(const char *text);
static void GripperApp_SendPrompt(void);
static void GripperApp_SendStatus(const char *status);
static void GripperApp_SendStrain(void);
static void GripperApp_ProcessRxByte(uint8_t rx_byte);
static void GripperApp_HandleCommand(char *command);
static HAL_StatusTypeDef GripperApp_SetServo(uint8_t servo_index, float angle_deg);
static HAL_StatusTypeDef GripperApp_SetJointGroup(uint8_t group_index, float angle_deg);
static HAL_StatusTypeDef GripperApp_SetAllServos(float angle_deg);
static void GripperApp_SetStartupPose(void);
static float GripperApp_ClampAngle(float angle_deg);

void GripperApp_Init(I2C_HandleTypeDef *pwm_i2c,
                     ADC_HandleTypeDef *strain_adc,
                     UART_HandleTypeDef *wireless_uart)
{
  app_uart = wireless_uart;
  command_length = 0U;
  last_telemetry_tick = HAL_GetTick();

  StrainAdc_Init(&strain_driver, strain_adc);

  if (PCA9685_Init(&pwm_driver,
                   pwm_i2c,
                   PCA9685_I2C_ADDRESS_7BIT,
                   PCA9685_PWM_FREQUENCY_HZ) != HAL_OK)
  {
    GripperApp_SendStatus("ERR PCA9685");
    return;
  }

  GripperApp_SetStartupPose();

#if GRIPPER_INSTALL_MODE
  telemetry_enabled = 0U;
  GripperApp_SendStatus("OK INSTALL_MODE");
#else
  telemetry_enabled = 1U;
  GripperApp_SendStatus("OK RUN_MODE");
#endif

  GripperApp_SendPrompt();
}

void GripperApp_Process(void)
{
  uint8_t rx_byte;

  while (HAL_UART_Receive(app_uart, &rx_byte, 1U, UART_RX_POLL_TIMEOUT_MS) == HAL_OK)
  {
    GripperApp_ProcessRxByte(rx_byte);
  }

#if !GRIPPER_INSTALL_MODE
  if ((telemetry_enabled != 0U) &&
      ((HAL_GetTick() - last_telemetry_tick) >= GRIPPER_TELEMETRY_PERIOD_MS))
  {
    last_telemetry_tick = HAL_GetTick();
    GripperApp_SendStrain();
  }
#endif
}

static void GripperApp_SetStartupPose(void)
{
#if GRIPPER_INSTALL_MODE
  (void)GripperApp_SetAllServos(GRIPPER_INSTALL_ANGLE_DEG);
#else
  (void)GripperApp_SetAllServos(GRIPPER_RUN_START_ANGLE_DEG);
#endif
}

static HAL_StatusTypeDef GripperApp_SetServo(uint8_t servo_index, float angle_deg)
{
  if (servo_index >= GRIPPER_SERVO_COUNT)
  {
    return HAL_ERROR;
  }

  angle_deg = GripperApp_ClampAngle(angle_deg);
  if (PCA9685_SetServoAngle(&pwm_driver,
                            servo_pwm_channels[servo_index],
                            angle_deg) != HAL_OK)
  {
    return HAL_ERROR;
  }

  servo_angles[servo_index] = angle_deg;
  return HAL_OK;
}

static HAL_StatusTypeDef GripperApp_SetAllServos(float angle_deg)
{
  uint8_t index;

  for (index = 0U; index < GRIPPER_SERVO_COUNT; index++)
  {
    if (GripperApp_SetServo(index, angle_deg) != HAL_OK)
    {
      return HAL_ERROR;
    }
  }

  return HAL_OK;
}

static HAL_StatusTypeDef GripperApp_SetJointGroup(uint8_t group_index, float angle_deg)
{
  uint8_t index;
  uint8_t servo_index;

  if (group_index >= GRIPPER_JOINT_GROUP_COUNT)
  {
    return HAL_ERROR;
  }

  for (index = 0U; index < joint_group_counts[group_index]; index++)
  {
    servo_index = joint_group_servos[group_index][index];
    if ((servo_index >= GRIPPER_SERVO_COUNT) ||
        (GripperApp_SetServo(servo_index, angle_deg) != HAL_OK))
    {
      return HAL_ERROR;
    }
  }

  return HAL_OK;
}

static void GripperApp_ProcessRxByte(uint8_t rx_byte)
{
  if ((rx_byte == '\r') || (rx_byte == '\n'))
  {
    if (command_length > 0U)
    {
      command_buffer[command_length] = '\0';
      GripperApp_HandleCommand(command_buffer);
      command_length = 0U;
      GripperApp_SendPrompt();
    }
    return;
  }

  if (command_length < (COMMAND_BUFFER_SIZE - 1U))
  {
    command_buffer[command_length] = (char)rx_byte;
    command_length++;
  }
  else
  {
    command_length = 0U;
    GripperApp_SendStatus("ERR LINE_TOO_LONG");
  }
}

static void GripperApp_HandleCommand(char *command)
{
  int servo_index;
  int joint_index;
  int telemetry_on;
  int angle_deg;

  if ((strcmp(command, GRIPPER_CMD_PING) == 0) || (strcmp(command, "ping") == 0))
  {
    GripperApp_SendStatus("OK PONG");
  }
  else if ((strcmp(command, GRIPPER_CMD_ZERO) == 0) || (strcmp(command, "zero") == 0))
  {
    if (GripperApp_SetAllServos(GRIPPER_INSTALL_ANGLE_DEG) == HAL_OK)
    {
      GripperApp_SendStatus("OK ZERO");
    }
    else
    {
      GripperApp_SendStatus("ERR ZERO");
    }
  }
  else if ((strcmp(command, GRIPPER_CMD_GET_STRAIN) == 0) || (strcmp(command, "get") == 0))
  {
    GripperApp_SendStrain();
  }
  else if (sscanf(command, GRIPPER_CMD_SERVO_FORMAT, &servo_index, &angle_deg) == 2)
  {
    if ((servo_index >= 1) && (servo_index <= (int)GRIPPER_SERVO_COUNT) &&
        (GripperApp_SetServo((uint8_t)(servo_index - 1), (float)angle_deg) == HAL_OK))
    {
      GripperApp_SendStatus("OK S");
    }
    else
    {
      GripperApp_SendStatus("ERR S");
    }
  }
  else if (sscanf(command, GRIPPER_CMD_JOINT_FORMAT, &joint_index, &angle_deg) == 2)
  {
    if ((joint_index >= 1) && (joint_index <= (int)GRIPPER_JOINT_GROUP_COUNT) &&
        (GripperApp_SetJointGroup((uint8_t)(joint_index - 1), (float)angle_deg) == HAL_OK))
    {
      GripperApp_SendStatus("OK J");
    }
    else
    {
      GripperApp_SendStatus("ERR J");
    }
  }
  else if (sscanf(command, GRIPPER_CMD_ALL_FORMAT, &angle_deg) == 1)
  {
    if (GripperApp_SetAllServos((float)angle_deg) == HAL_OK)
    {
      GripperApp_SendStatus("OK ALL");
    }
    else
    {
      GripperApp_SendStatus("ERR ALL");
    }
  }
  else if (sscanf(command, GRIPPER_CMD_TELEMETRY_FORMAT, &telemetry_on) == 1)
  {
    telemetry_enabled = (telemetry_on != 0) ? 1U : 0U;
    GripperApp_SendStatus("OK TELE");
  }
  else
  {
    GripperApp_SendStatus("ERR UNKNOWN_CMD");
  }
}

static void GripperApp_SendStrain(void)
{
  uint16_t values[STRAIN_ADC_CHANNEL_COUNT];
  char line[80];

  if (StrainAdc_ReadAllRaw(&strain_driver, values) != HAL_OK)
  {
    GripperApp_SendStatus("ERR ADC");
    return;
  }

  (void)snprintf(line, sizeof(line), "ADC,%u,%u,%u,%u\r\n",
                 values[0], values[1], values[2], values[3]);
  GripperApp_SendText(line);
}

static void GripperApp_SendPrompt(void)
{
  GripperApp_SendText("> ");
}

static void GripperApp_SendStatus(const char *status)
{
  char line[48];

  (void)snprintf(line, sizeof(line), "%s\r\n", status);
  GripperApp_SendText(line);
}

static void GripperApp_SendText(const char *text)
{
  if ((app_uart != NULL) && (text != NULL))
  {
    (void)HAL_UART_Transmit(app_uart,
                            (uint8_t *)text,
                            (uint16_t)strlen(text),
                            UART_TX_TIMEOUT_MS);
  }
}

static float GripperApp_ClampAngle(float angle_deg)
{
  if (angle_deg < GRIPPER_SERVO_MIN_DEG)
  {
    return GRIPPER_SERVO_MIN_DEG;
  }

  if (angle_deg > GRIPPER_SERVO_MAX_DEG)
  {
    return GRIPPER_SERVO_MAX_DEG;
  }

  return angle_deg;
}
