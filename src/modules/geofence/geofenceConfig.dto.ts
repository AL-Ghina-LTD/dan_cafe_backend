export type GeofenceConfigPublic = {
  geofenceEnabled: boolean;
  geofenceRadiusMeters: number;
};

export type MobileGeofenceBranchPublic = {
  id: string;
  nameEn: string;
  nameAr: string;
  latitude: number;
  longitude: number;
};

export type MobileConfigPublic = GeofenceConfigPublic & {
  branches: MobileGeofenceBranchPublic[];
};