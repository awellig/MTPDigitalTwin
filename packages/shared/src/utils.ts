// Utility functions for MTP and OPC UA operations

// Node ID utilities
export class NodeIdUtils {
  static parseNodeId(nodeId: string): { namespace: number; identifier: string; type: string } {
    const match = nodeId.match(/^ns=(\d+);([sits])=(.+)$/);
    if (!match) {
      throw new Error(`Invalid NodeId format: ${nodeId}`);
    }
    
    const [, ns, type, identifier] = match;
    const typeMap: Record<string, string> = {
      's': 'string',
      'i': 'numeric', 
      't': 'guid',
      'b': 'opaque'
    };

    return {
      namespace: parseInt(ns, 10),
      identifier,
      type: typeMap[type] || 'unknown'
    };
  }

  static createNodeId(namespace: number, identifier: string, type: 'string' | 'numeric' = 'string'): string {
    const typeChar = type === 'string' ? 's' : 'i';
    return `ns=${namespace};${typeChar}=${identifier}`;
  }

  static getModuleFromNodeId(nodeId: string): string {
    const parsed = NodeIdUtils.parseNodeId(nodeId);
    return parsed.identifier.split('.')[0];
  }

  static getParameterFromNodeId(nodeId: string): string {
    const parsed = NodeIdUtils.parseNodeId(nodeId);
    const parts = parsed.identifier.split('.');
    return parts[1] || '';
  }
}

// Data type conversion utilities
export class DataTypeUtils {
  static convertToOpcUaType(value: unknown, dataType: string): unknown {
    switch (dataType) {
      case 'Double':
        return typeof value === 'number' ? value : parseFloat(String(value));
      case 'Int32':
        return typeof value === 'number' ? Math.round(value) : parseInt(String(value), 10);
      case 'Boolean':
        return Boolean(value);
      case 'String':
        return String(value);
      default:
        return value;
    }
  }

  static validateRange(value: number, min?: number, max?: number): boolean {
    if (min !== undefined && value < min) return false;
    if (max !== undefined && value > max) return false;
    return true;
  }

  static clampToRange(value: number, min?: number, max?: number): number {
    let result = value;
    if (min !== undefined && result < min) result = min;
    if (max !== undefined && result > max) result = max;
    return result;
  }
}

// Time utilities
export class TimeUtils {
  static now(): string {
    return new Date().toISOString();
  }

  static formatTimestamp(timestamp: string | Date, format: 'short' | 'long' | 'time' = 'short'): string {
    const date = typeof timestamp === 'string' ? new Date(timestamp) : timestamp;
    
    switch (format) {
      case 'short':
        return date.toLocaleString();
      case 'long':
        return date.toISOString();
      case 'time':
        return date.toLocaleTimeString();
      default:
        return date.toString();
    }
  }

  static isRecent(timestamp: string | Date, maxAgeMs: number = 5000): boolean {
    const date = typeof timestamp === 'string' ? new Date(timestamp) : timestamp;
    return Date.now() - date.getTime() < maxAgeMs;
  }
}

// Value formatting utilities
export class ValueUtils {
  static formatValue(value: unknown, precision?: number, unit?: string): string {
    if (value === null || value === undefined) return '--';
    
    if (typeof value === 'number') {
      const formatted = precision !== undefined 
        ? value.toFixed(precision)
        : value.toString();
      return unit ? `${formatted} ${unit}` : formatted;
    }
    
    if (typeof value === 'boolean') {
      return value ? 'ON' : 'OFF';
    }
    
    return String(value);
  }

  static parseNumericValue(input: string): number | null {
    const cleaned = input.replace(/[^\d.-]/g, '');
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? null : parsed;
  }

  static generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }
}

// Equipment simulation utilities
export class SimulationUtils {
  // First-order lag simulation (for temperature control, etc.)
  static firstOrderLag(current: number, target: number, timeConstant: number, deltaTime: number): number {
    const alpha = deltaTime / (timeConstant + deltaTime);
    return current + alpha * (target - current);
  }

  // Gaussian peak generation (for chromatography UV signals)
  static gaussianPeak(x: number, center: number, width: number, amplitude: number = 1): number {
    const exp = -Math.pow((x - center) / width, 2) / 2;
    return amplitude * Math.exp(exp);
  }

  // Noise generation
  static addNoise(value: number, noiseLevel: number = 0.01): number {
    const noise = (Math.random() - 0.5) * 2 * noiseLevel * value;
    return value + noise;
  }

  // Ramp function
  static ramp(current: number, target: number, rate: number, deltaTime: number): number {
    const delta = target - current;
    const maxChange = rate * deltaTime;
    
    if (Math.abs(delta) <= maxChange) {
      return target;
    }
    
    return current + Math.sign(delta) * maxChange;
  }

  // Deadband function (prevents chattering)
  static deadband(value: number, center: number, band: number): number {
    const delta = value - center;
    if (Math.abs(delta) < band) return center;
    return value;
  }
}

// WebSocket message helpers
export class MessageUtils {
  static createValueMessage(nodeId: string, value: unknown): object {
    return {
      type: 'value',
      nodeId,
      value,
      timestamp: TimeUtils.now()
    };
  }

  static createAlarmMessage(nodeId: string, active: boolean, severity?: number): object {
    return {
      type: 'alarm',
      nodeId,
      value: { active, severity },
      timestamp: TimeUtils.now()
    };
  }

  static createErrorMessage(error: string, nodeId?: string): object {
    return {
      type: 'error',
      nodeId,
      error,
      timestamp: TimeUtils.now()
    };
  }
}

export default {
  NodeIdUtils,
  DataTypeUtils, 
  TimeUtils,
  ValueUtils,
  SimulationUtils,
  MessageUtils
};