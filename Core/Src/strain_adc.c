/* USER CODE BEGIN Header */
/**
  ******************************************************************************
  * @file    strain_adc.c
  * @brief   Four-channel strain ADC sampler.
  ******************************************************************************
  */
/* USER CODE END Header */

#include "strain_adc.h"

#define STRAIN_ADC_TIMEOUT_MS  10U

static const uint32_t strain_adc_channels[STRAIN_ADC_CHANNEL_COUNT] =
{
  ADC_CHANNEL_1,
  ADC_CHANNEL_2,
  ADC_CHANNEL_3,
  ADC_CHANNEL_4
};

void StrainAdc_Init(StrainAdc_HandleTypeDef *dev, ADC_HandleTypeDef *hadc)
{
  if (dev != NULL)
  {
    dev->hadc = hadc;
    if (hadc != NULL)
    {
      (void)HAL_ADCEx_Calibration_Start(hadc);
    }
  }
}

HAL_StatusTypeDef StrainAdc_ReadRaw(StrainAdc_HandleTypeDef *dev,
                                    uint8_t index,
                                    uint16_t *value)
{
  ADC_ChannelConfTypeDef config = {0};
  HAL_StatusTypeDef status;

  if ((dev == NULL) || (dev->hadc == NULL) ||
      (value == NULL) || (index >= STRAIN_ADC_CHANNEL_COUNT))
  {
    return HAL_ERROR;
  }

  config.Channel = strain_adc_channels[index];
  config.Rank = ADC_REGULAR_RANK_1;
  config.SamplingTime = ADC_SAMPLETIME_55CYCLES_5;

  status = HAL_ADC_ConfigChannel(dev->hadc, &config);
  if (status != HAL_OK)
  {
    return status;
  }

  status = HAL_ADC_Start(dev->hadc);
  if (status != HAL_OK)
  {
    return status;
  }

  status = HAL_ADC_PollForConversion(dev->hadc, STRAIN_ADC_TIMEOUT_MS);
  if (status == HAL_OK)
  {
    *value = (uint16_t)HAL_ADC_GetValue(dev->hadc);
  }

  (void)HAL_ADC_Stop(dev->hadc);
  return status;
}

HAL_StatusTypeDef StrainAdc_ReadAllRaw(StrainAdc_HandleTypeDef *dev,
                                       uint16_t values[STRAIN_ADC_CHANNEL_COUNT])
{
  uint8_t index;

  if (values == NULL)
  {
    return HAL_ERROR;
  }

  for (index = 0U; index < STRAIN_ADC_CHANNEL_COUNT; index++)
  {
    if (StrainAdc_ReadRaw(dev, index, &values[index]) != HAL_OK)
    {
      return HAL_ERROR;
    }
  }

  return HAL_OK;
}
