/* USER CODE BEGIN Header */
/**
  ******************************************************************************
  * @file    strain_adc.h
  * @brief   Four-channel strain ADC sampler.
  ******************************************************************************
  */
/* USER CODE END Header */

#ifndef STRAIN_ADC_H
#define STRAIN_ADC_H

#ifdef __cplusplus
extern "C" {
#endif

#include "stm32f1xx_hal.h"
#include <stdint.h>

#define STRAIN_ADC_CHANNEL_COUNT 4U

typedef struct
{
  ADC_HandleTypeDef *hadc;
} StrainAdc_HandleTypeDef;

void StrainAdc_Init(StrainAdc_HandleTypeDef *dev, ADC_HandleTypeDef *hadc);
HAL_StatusTypeDef StrainAdc_ReadRaw(StrainAdc_HandleTypeDef *dev,
                                    uint8_t index,
                                    uint16_t *value);
HAL_StatusTypeDef StrainAdc_ReadAllRaw(StrainAdc_HandleTypeDef *dev,
                                       uint16_t values[STRAIN_ADC_CHANNEL_COUNT]);

#ifdef __cplusplus
}
#endif

#endif /* STRAIN_ADC_H */
