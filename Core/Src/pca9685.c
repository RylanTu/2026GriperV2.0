/* USER CODE BEGIN Header */
/**
  ******************************************************************************
  * @file    pca9685.c
  * @brief   PCA9685 PWM driver.
  ******************************************************************************
  */
/* USER CODE END Header */

#include "pca9685.h"
#include "gripper_config.h"

#define PCA9685_MODE1_REG          0x00U
#define PCA9685_MODE2_REG          0x01U
#define PCA9685_LED0_ON_L_REG      0x06U
#define PCA9685_ALL_LED_ON_L_REG   0xFAU
#define PCA9685_PRESCALE_REG       0xFEU

#define PCA9685_MODE1_RESTART      0x80U
#define PCA9685_MODE1_SLEEP        0x10U
#define PCA9685_MODE1_AI           0x20U
#define PCA9685_MODE2_OUTDRV       0x04U

#define PCA9685_TICKS_PER_PERIOD   4096.0f
#define PCA9685_OSC_CLOCK_HZ       25000000.0f
#define PCA9685_I2C_TIMEOUT_MS     20U

static HAL_StatusTypeDef PCA9685_Write8(PCA9685_HandleTypeDef *dev,
                                        uint8_t reg,
                                        uint8_t value);
static uint8_t PCA9685_CalcPrescale(uint16_t frequency_hz);
static float PCA9685_ClampFloat(float value, float min_value, float max_value);

HAL_StatusTypeDef PCA9685_Init(PCA9685_HandleTypeDef *dev,
                               I2C_HandleTypeDef *hi2c,
                               uint8_t address_7bit,
                               uint16_t frequency_hz)
{
  uint8_t prescale;

  if ((dev == NULL) || (hi2c == NULL) || (frequency_hz == 0U))
  {
    return HAL_ERROR;
  }

  dev->hi2c = hi2c;
  dev->address_7bit = address_7bit;
  dev->frequency_hz = frequency_hz;
  prescale = PCA9685_CalcPrescale(frequency_hz);

  if (PCA9685_Write8(dev, PCA9685_MODE1_REG, PCA9685_MODE1_SLEEP) != HAL_OK)
  {
    return HAL_ERROR;
  }

  if (PCA9685_Write8(dev, PCA9685_PRESCALE_REG, prescale) != HAL_OK)
  {
    return HAL_ERROR;
  }

  if (PCA9685_Write8(dev, PCA9685_MODE2_REG, PCA9685_MODE2_OUTDRV) != HAL_OK)
  {
    return HAL_ERROR;
  }

  if (PCA9685_Write8(dev, PCA9685_MODE1_REG, PCA9685_MODE1_AI) != HAL_OK)
  {
    return HAL_ERROR;
  }

  HAL_Delay(1U);
  return PCA9685_Write8(dev, PCA9685_MODE1_REG,
                        PCA9685_MODE1_AI | PCA9685_MODE1_RESTART);
}

HAL_StatusTypeDef PCA9685_SetPwm(PCA9685_HandleTypeDef *dev,
                                 uint8_t channel,
                                 uint16_t on_tick,
                                 uint16_t off_tick)
{
  uint8_t buffer[5];

  if ((dev == NULL) || (dev->hi2c == NULL) || (channel > 15U))
  {
    return HAL_ERROR;
  }

  on_tick &= 0x0FFFU;
  off_tick &= 0x0FFFU;

  buffer[0] = (uint8_t)(PCA9685_LED0_ON_L_REG + (4U * channel));
  buffer[1] = (uint8_t)(on_tick & 0xFFU);
  buffer[2] = (uint8_t)(on_tick >> 8U);
  buffer[3] = (uint8_t)(off_tick & 0xFFU);
  buffer[4] = (uint8_t)(off_tick >> 8U);

  return HAL_I2C_Master_Transmit(dev->hi2c,
                                 (uint16_t)(dev->address_7bit << 1U),
                                 buffer,
                                 sizeof(buffer),
                                 PCA9685_I2C_TIMEOUT_MS);
}

HAL_StatusTypeDef PCA9685_SetServoAngle(PCA9685_HandleTypeDef *dev,
                                         uint8_t channel,
                                         float angle_deg)
{
  float pulse_us;
  float period_us;
  uint16_t off_tick;

  if ((dev == NULL) || (dev->frequency_hz == 0U))
  {
    return HAL_ERROR;
  }

  angle_deg = PCA9685_ClampFloat(angle_deg,
                                 GRIPPER_SERVO_MIN_DEG,
                                 GRIPPER_SERVO_MAX_DEG);
  pulse_us = GRIPPER_SERVO_MIN_PULSE_US +
             ((angle_deg - GRIPPER_SERVO_MIN_DEG) *
              (GRIPPER_SERVO_MAX_PULSE_US - GRIPPER_SERVO_MIN_PULSE_US) /
              (GRIPPER_SERVO_MAX_DEG - GRIPPER_SERVO_MIN_DEG));
  period_us = 1000000.0f / (float)dev->frequency_hz;
  off_tick = (uint16_t)((pulse_us * PCA9685_TICKS_PER_PERIOD / period_us) + 0.5f);

  if (off_tick > 4095U)
  {
    off_tick = 4095U;
  }

  return PCA9685_SetPwm(dev, channel, 0U, off_tick);
}

HAL_StatusTypeDef PCA9685_SetAllOff(PCA9685_HandleTypeDef *dev)
{
  uint8_t buffer[5];

  if ((dev == NULL) || (dev->hi2c == NULL))
  {
    return HAL_ERROR;
  }

  buffer[0] = PCA9685_ALL_LED_ON_L_REG;
  buffer[1] = 0U;
  buffer[2] = 0U;
  buffer[3] = 0U;
  buffer[4] = 0x10U;

  return HAL_I2C_Master_Transmit(dev->hi2c,
                                 (uint16_t)(dev->address_7bit << 1U),
                                 buffer,
                                 sizeof(buffer),
                                 PCA9685_I2C_TIMEOUT_MS);
}

static HAL_StatusTypeDef PCA9685_Write8(PCA9685_HandleTypeDef *dev,
                                        uint8_t reg,
                                        uint8_t value)
{
  uint8_t buffer[2];

  buffer[0] = reg;
  buffer[1] = value;

  return HAL_I2C_Master_Transmit(dev->hi2c,
                                 (uint16_t)(dev->address_7bit << 1U),
                                 buffer,
                                 sizeof(buffer),
                                 PCA9685_I2C_TIMEOUT_MS);
}

static uint8_t PCA9685_CalcPrescale(uint16_t frequency_hz)
{
  float prescale;

  prescale = (PCA9685_OSC_CLOCK_HZ /
              (PCA9685_TICKS_PER_PERIOD * (float)frequency_hz)) - 1.0f;
  return (uint8_t)(prescale + 0.5f);
}

static float PCA9685_ClampFloat(float value, float min_value, float max_value)
{
  if (value < min_value)
  {
    return min_value;
  }

  if (value > max_value)
  {
    return max_value;
  }

  return value;
}
