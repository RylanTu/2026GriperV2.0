/* USER CODE BEGIN Header */
/**
  ******************************************************************************
  * @file    gripper_app.h
  * @brief   Gripper application entry points.
  ******************************************************************************
  */
/* USER CODE END Header */

#ifndef GRIPPER_APP_H
#define GRIPPER_APP_H

#ifdef __cplusplus
extern "C" {
#endif

#include "stm32f1xx_hal.h"

void GripperApp_Init(I2C_HandleTypeDef *pwm_i2c,
                     ADC_HandleTypeDef *strain_adc,
                     UART_HandleTypeDef *wireless_uart);
void GripperApp_Process(void);

#ifdef __cplusplus
}
#endif

#endif /* GRIPPER_APP_H */
