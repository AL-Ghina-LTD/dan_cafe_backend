import Joi from 'joi';

import {
  GEOFENCE_RADIUS_MAX_METERS,
  GEOFENCE_RADIUS_MIN_METERS,
} from '../../modules/geofence/geofenceConfig.constants';

export const updateOrganizationGeofenceConfigBodySchema = Joi.object({
  geofenceEnabled: Joi.boolean().required(),
  geofenceRadiusMeters: Joi.number()
    .integer()
    .min(GEOFENCE_RADIUS_MIN_METERS)
    .max(GEOFENCE_RADIUS_MAX_METERS)
    .required(),
}).required();