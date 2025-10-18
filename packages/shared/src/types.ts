import { z } from 'zod';

// Core MTP Types
export const ServiceSchema = z.object({
  name: z.string(),
  methodNodeId: z.string(),
  description: z.string().optional(),
});

export const ParameterSchema = z.object({
  name: z.string(),
  dataType: z.enum(['Double', 'Int32', 'Boolean', 'String']),
  unit: z.string().optional(),
  nodeId: z.string(),
  default: z.union([z.number(), z.string(), z.boolean()]).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  precision: z.number().optional(),
  readOnly: z.boolean().default(false),
});

export const AlarmSchema = z.object({
  name: z.string(),
  nodeId: z.string(),
  severity: z.number().min(1).max(1000),
  description: z.string().optional(),
});

export const HMIWidgetSchema = z.object({
  kind: z.enum(['Gauge', 'Trend', 'Slider', 'Numeric', 'Toggle', 'Button', 'Alarm', 'StatusBadge']),
  label: z.string(),
  bind: z.string().optional(), // For value binding
  invoke: z.string().optional(), // For method calls
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
  precision: z.number().optional(),
  series: z.array(z.string()).optional(), // For trend widgets
  windowSec: z.number().optional(), // Trend window
  row: z.number().optional(),
  col: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
});

export const ProcessDisplaySchema = z.object({
  page: z.string(),
  widgets: z.array(HMIWidgetSchema),
});

export const ModuleSchema = z.object({
  name: z.string(),
  class: z.string(),
  description: z.string().optional(),
  services: z.array(ServiceSchema),
  parameters: z.array(ParameterSchema),
  alarms: z.array(AlarmSchema),
  processDisplays: z.array(ProcessDisplaySchema),
});

export const MTPManifestSchema = z.object({
  manifestId: z.string(),
  version: z.string().default('1.0.0'),
  created: z.string().datetime().optional(),
  modules: z.array(ModuleSchema),
});

// D2O Recipe Schema
export const D2ORecipeStepSchema = z.object({
  id: z.string(),
  name: z.string(),
  equipment: z.string(),
  operation: z.string(),
  parameters: z.record(z.unknown()),
  duration: z.number().optional(),
  temperature: z.number().optional(),
  pressure: z.number().optional(),
});

export const D2ORecipeSchema = z.object({
  recipeId: z.string(),
  name: z.string(),
  description: z.string().optional(),
  created: z.string().datetime().optional(),
  steps: z.array(D2ORecipeStepSchema),
  equipment: z.array(z.string()),
  metadata: z.record(z.unknown()).optional(),
});

// OPC UA Types
export const UADataValueSchema = z.object({
  nodeId: z.string(),
  value: z.unknown(),
  timestamp: z.string().datetime(),
  statusCode: z.string().optional(),
});

export const UAMethodCallSchema = z.object({
  methodNodeId: z.string(),
  args: z.array(z.unknown()).optional(),
});

// WebSocket Message Types
export const WSMessageSchema = z.object({
  type: z.enum(['value', 'alarm', 'method', 'subscription', 'error']),
  nodeId: z.string().optional(),
  value: z.unknown().optional(),
  timestamp: z.string().datetime().optional(),
  error: z.string().optional(),
});

// Export types
export type Service = z.infer<typeof ServiceSchema>;
export type Parameter = z.infer<typeof ParameterSchema>;
export type Alarm = z.infer<typeof AlarmSchema>;
export type HMIWidget = z.infer<typeof HMIWidgetSchema>;
export type ProcessDisplay = z.infer<typeof ProcessDisplaySchema>;
export type Module = z.infer<typeof ModuleSchema>;
export type MTPManifest = z.infer<typeof MTPManifestSchema>;
export type D2ORecipeStep = z.infer<typeof D2ORecipeStepSchema>;
export type D2ORecipe = z.infer<typeof D2ORecipeSchema>;
export type UADataValue = z.infer<typeof UADataValueSchema>;
export type UAMethodCall = z.infer<typeof UAMethodCallSchema>;
export type WSMessage = z.infer<typeof WSMessageSchema>;

// Equipment Classes
export enum EquipmentClass {
  ReactorModule = 'ReactorModule',
  BufferPrep = 'BufferPrep', 
  Chromatography = 'Chromatography',
  SterileFiltration = 'SterileFiltration'
}

// Alarm Severities
export enum AlarmSeverity {
  Low = 400,
  Medium = 500,
  High = 600,
  Critical = 700,
  Emergency = 1000
}