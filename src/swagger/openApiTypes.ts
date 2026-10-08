export type OpenApiComponents = {
  schemas?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
  responses?: Record<string, unknown>;
  securitySchemes?: Record<string, unknown>;
};

export type OpenApiDocument = {
  openapi: string;
  info: {
    title: string;
    description: string;
    version: string;
  };
  servers?: unknown[];
  tags?: Array<{ name: string; description?: string }>;
  paths: Record<string, unknown>;
  components?: OpenApiComponents;
};
