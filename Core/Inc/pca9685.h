/* USER CODE BEGIN Header */
/**
  ******************************************************************************
  * @file    pca9685.h
  * @brief   PCA9685 PWM driver.
  ******************************************************************************
  */
/* USER CODE END Header */

#ifndef PCA9685_H
#define PCA9685_H

#ifdef __cplusplus
extern "C" {
#endif

#include "stm32f1xx_hal.h"
#include <stdint.h>

typedef struct
{
  I2C_HandleTypeDef *hi2c;
  uint8_t address_7bit;
  uint16_t frequency_hz;
} PCA9685_HandleTypeDef;

HAL_StatusTypeDef PCA9685_Init(PCA9685_HandleTypeDef *dev,
                               I2C_HandleTypeDef *hi2c,
                               uint8_t address_7bit,
                               uint16_t frequency_hz);
HAL_StatusTypeDef PCA9685_SetPwm(PCA9685_HandleTypeDef *dev,
                                 uint8_t channel,
                                 uint16_t on_tick,
                                 uint16_t off_tick);
HAL_StatusTypeDef PCA9685_SetServoAngle(PCA9685_HandleTypeDef *dev,
                                         uint8_t channel,
                                         float angle_deg);
HAL_StatusTypeDef PCA9685_SetAllOff(PCA9685_HandleTypeDef *dev);

#ifdef __cplusplus
}
#endif

#endif /* PCA9685_H */
