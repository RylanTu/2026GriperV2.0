/* USER CODE BEGIN Header */
/**
  ******************************************************************************
  * @file    gripper_config.h
  * @brief   Gripper application configuration.
  ******************************************************************************
  */
/* USER CODE END Header */

#ifndef GRIPPER_CONFIG_H
#define GRIPPER_CONFIG_H

#ifdef __cplusplus
extern "C" {
#endif

/* Change only this macro to switch between installation and normal use.
 * 1: all servos hold GRIPPER_INSTALL_ANGLE_DEG for mechanical installation.
 * 0: normal serial-control mode.
 */
#define GRIPPER_INSTALL_MODE              1

#define GRIPPER_SERVO_COUNT               8U
#define GRIPPER_STRAIN_COUNT              4U
#define GRIPPER_JOINT_GROUP_COUNT         2U
#define GRIPPER_JOINT_GROUP_MAX_SERVOS    4U

#define PCA9685_I2C_ADDRESS_7BIT          0x40U
#define PCA9685_PWM_FREQUENCY_HZ          50U

#define GRIPPER_SERVO_MIN_DEG             0.0f
#define GRIPPER_SERVO_MAX_DEG             270.0f
#define GRIPPER_SERVO_MIN_PULSE_US        500.0f
#define GRIPPER_SERVO_MAX_PULSE_US        2500.0f

/* Set this angle to the mechanically safe installation position. */
#define GRIPPER_INSTALL_ANGLE_DEG         90.0f

/* Normal-mode power-on target before commands are received. */
#define GRIPPER_RUN_START_ANGLE_DEG       90.0f

/* Periodic strain telemetry interval in normal mode. */
#define GRIPPER_TELEMETRY_PERIOD_MS       100U

/* Servo wiring and joint grouping.
 * Servo indexes are logical S0-S7. PWM channels are PCA9685 outputs S0-S7.
 * Joint group 1 controls S0-S3, joint group 2 controls S4-S7 by default.
 */
#define GRIPPER_SERVO_PWM_CHANNELS        {0U, 1U, 2U, 3U, 4U, 5U, 6U, 7U}
#define GRIPPER_JOINT_GROUP_SERVO_COUNTS  {4U, 4U}
#define GRIPPER_JOINT_GROUP_SERVOS        {{0U, 1U, 2U, 3U}, {4U, 5U, 6U, 7U}}

/* Text command interface definitions. */
#define GRIPPER_CMD_PING                  "PING"
#define GRIPPER_CMD_ZERO                  "ZERO"
#define GRIPPER_CMD_GET_STRAIN            "GET"
#define GRIPPER_CMD_SERVO_FORMAT          "S %d %d"
#define GRIPPER_CMD_JOINT_FORMAT          "J %d %d"
#define GRIPPER_CMD_ALL_FORMAT            "ALL %d"
#define GRIPPER_CMD_TELEMETRY_FORMAT      "TELE %d"

#ifdef __cplusplus
}
#endif

#endif /* GRIPPER_CONFIG_H */
