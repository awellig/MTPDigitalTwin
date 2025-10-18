import { SimulationUtils, NodeIdUtils } from '@biomanuf/shared';

interface ModuleState {
  name: string;
  class: string;
  parameters: Record<string, any>;
  alarms: Record<string, boolean>;
  services: Record<string, any>;
  isRunning: boolean;
  currentOperation?: string;
}

export class EquipmentSimulator {
  private modules: Map<string, ModuleState> = new Map();
  private simulationTimer?: NodeJS.Timeout;
  private lastUpdate: number = Date.now();

  start(): void {
    this.simulationTimer = setInterval(() => {
      this.updateSimulation();
    }, 250); // Update every 250ms
    console.log('Equipment simulation started');
  }

  stop(): void {
    if (this.simulationTimer) {
      clearInterval(this.simulationTimer);
      this.simulationTimer = undefined;
    }
    console.log('Equipment simulation stopped');
  }

  addModule(moduleConfig: any): void {
    const module: ModuleState = {
      name: moduleConfig.name,
      class: moduleConfig.class,
      parameters: {},
      alarms: {},
      services: {},
      isRunning: false
    };

    // Initialize parameters with defaults
    moduleConfig.parameters?.forEach((param: any) => {
      const key = param.nodeId;
      module.parameters[key] = param.default || this.getDefaultValue(param.dataType, moduleConfig.class, param.name);
    });

    // Initialize alarms as inactive
    moduleConfig.alarms?.forEach((alarm: any) => {
      module.alarms[alarm.nodeId] = false;
    });

    this.modules.set(moduleConfig.name, module);
    console.log(`Added module: ${moduleConfig.name} (${moduleConfig.class})`);
  }

  getParameterValue(nodeId: string): any {
    const moduleName = NodeIdUtils.getModuleFromNodeId(nodeId);
    const module = this.modules.get(moduleName);
    return module?.parameters[nodeId];
  }

  setParameterValue(nodeId: string, value: any): void {
    const moduleName = NodeIdUtils.getModuleFromNodeId(nodeId);
    const module = this.modules.get(moduleName);
    if (module) {
      module.parameters[nodeId] = value;
    }
  }

  getAlarmState(nodeId: string): boolean {
    const moduleName = NodeIdUtils.getModuleFromNodeId(nodeId);
    const module = this.modules.get(moduleName);
    return module?.alarms[nodeId] || false;
  }

  executeService(methodNodeId: string, serviceName: string): boolean {
    const moduleName = NodeIdUtils.getModuleFromNodeId(methodNodeId);
    const module = this.modules.get(moduleName);
    
    if (!module) return false;

    console.log(`Executing service ${serviceName} on ${moduleName}`);

    switch (serviceName.toLowerCase()) {
      case 'start':
        module.isRunning = true;
        module.currentOperation = 'running';
        break;
      case 'stop':
        module.isRunning = false;
        module.currentOperation = 'stopped';
        break;
      case 'hold':
        module.currentOperation = 'holding';
        break;
      case 'sip':
        module.currentOperation = 'sip';
        this.startSIPCycle(module);
        break;
      case 'fill':
        module.currentOperation = 'filling';
        this.startFillOperation(module);
        break;
      case 'mix':
        module.currentOperation = 'mixing';
        break;
      case 'transfer':
        module.currentOperation = 'transferring';
        break;
      case 'prime':
        module.currentOperation = 'priming';
        break;
      case 'load':
        module.currentOperation = 'loading';
        break;
      case 'elute':
        module.currentOperation = 'eluting';
        this.startEluteOperation(module);
        break;
      case 'regenerate':
        module.currentOperation = 'regenerating';
        break;
      case 'integritytest':
        module.currentOperation = 'testing';
        this.runIntegrityTest(module);
        break;
    }

    return true;
  }

  private updateSimulation(): void {
    const now = Date.now();
    const deltaTime = (now - this.lastUpdate) / 1000; // Convert to seconds
    this.lastUpdate = now;

    for (const [moduleName, module] of this.modules) {
      this.updateModuleSimulation(module, deltaTime);
    }
  }

  private updateModuleSimulation(module: ModuleState, deltaTime: number): void {
    switch (module.class) {
      case 'ReactorModule':
        this.updateReactorSimulation(module, deltaTime);
        break;
      case 'BufferPrep':
        this.updateBufferPrepSimulation(module, deltaTime);
        break;
      case 'Chromatography':
        this.updateChromatographySimulation(module, deltaTime);
        break;
      case 'SterileFiltration':
        this.updateSterileFiltrationSimulation(module, deltaTime);
        break;
    }
  }

  private updateReactorSimulation(module: ModuleState, deltaTime: number): void {
    const tempSPNode = `ns=1;s=${module.name}.TemperatureSP`;
    const tempPVNode = `ns=1;s=${module.name}.TemperaturePV`;
    const doNode = `ns=1;s=${module.name}.DO`;
    const phNode = `ns=1;s=${module.name}.pH`;
    const rpmNode = `ns=1;s=${module.name}.AgitatorRPM`;
    const foamNode = `ns=1;s=${module.name}.Foam`;

    // Temperature control with first-order lag
    const tempSP = module.parameters[tempSPNode] || 36.5;
    const tempPV = module.parameters[tempPVNode] || 25;
    const newTempPV = SimulationUtils.firstOrderLag(tempPV, tempSP, 30, deltaTime); // 30s time constant
    module.parameters[tempPVNode] = SimulationUtils.addNoise(newTempPV, 0.002);

    // DO simulation (decreases with higher RPM, increases with aeration)
    const rpm = module.parameters[rpmNode] || 800;
    const currentDO = module.parameters[doNode] || 50;
    let targetDO = 50;
    
    if (module.isRunning) {
      // RPM affects oxygen consumption
      targetDO = 60 - (rpm - 800) * 0.02; // Higher RPM = more O2 consumption
      targetDO = Math.max(20, Math.min(100, targetDO));
    }
    
    const newDO = SimulationUtils.firstOrderLag(currentDO, targetDO, 45, deltaTime);
    module.parameters[doNode] = SimulationUtils.addNoise(newDO, 0.01);

    // pH simulation (slowly drifts during culture)
    const currentPH = module.parameters[phNode] || 7.0;
    let targetPH = 7.0;
    if (module.isRunning) {
      targetPH = 6.95; // Slight acidification during culture
    }
    const newPH = SimulationUtils.firstOrderLag(currentPH, targetPH, 120, deltaTime);
    module.parameters[phNode] = SimulationUtils.addNoise(newPH, 0.002);

    // Foam simulation (increases with high RPM)
    const currentFoam = module.parameters[foamNode] || 5;
    let targetFoam = 5;
    if (rpm > 1000) {
      targetFoam = 15 + (rpm - 1000) * 0.05;
    }
    const newFoam = SimulationUtils.firstOrderLag(currentFoam, targetFoam, 20, deltaTime);
    module.parameters[foamNode] = Math.max(0, Math.min(100, SimulationUtils.addNoise(newFoam, 0.01)));

    // Update alarms
    const tempHighNode = `ns=1;s=${module.name}.TempHigh`;
    const phLowNode = `ns=1;s=${module.name}.pHLow`;
    const doLowNode = `ns=1;s=${module.name}.DOLow`;

    module.alarms[tempHighNode] = module.parameters[tempPVNode] > 38;
    module.alarms[phLowNode] = module.parameters[phNode] < 6.8;
    module.alarms[doLowNode] = module.parameters[doNode] < 30;
  }

  private updateBufferPrepSimulation(module: ModuleState, deltaTime: number): void {
    const levelNode = `ns=1;s=${module.name}.Level`;
    const phNode = `ns=1;s=${module.name}.pH`;
    const condNode = `ns=1;s=${module.name}.Cond`;
    const tempNode = `ns=1;s=${module.name}.TemperaturePV`;

    // Level changes based on operation
    let currentLevel = module.parameters[levelNode] || 0;
    
    switch (module.currentOperation) {
      case 'filling':
        currentLevel = Math.min(1000, currentLevel + 50 * deltaTime); // 50 L/s fill rate
        if (currentLevel >= 950) module.currentOperation = 'idle';
        break;
      case 'transferring':
        currentLevel = Math.max(0, currentLevel - 30 * deltaTime); // 30 L/s transfer rate
        if (currentLevel <= 10) module.currentOperation = 'idle';
        break;
    }
    
    module.parameters[levelNode] = currentLevel;

    // pH and conductivity simulation
    const currentPH = module.parameters[phNode] || 7.2;
    const targetPH = module.currentOperation === 'mixing' ? 7.2 : currentPH;
    module.parameters[phNode] = SimulationUtils.addNoise(
      SimulationUtils.firstOrderLag(currentPH, targetPH, 60, deltaTime), 0.005
    );

    const currentCond = module.parameters[condNode] || 12.5;
    module.parameters[condNode] = SimulationUtils.addNoise(currentCond, 0.01);

    // Temperature (ambient)
    module.parameters[tempNode] = SimulationUtils.addNoise(25, 0.01);

    // Alarms
    const overfillNode = `ns=1;s=${module.name}.Overfill`;
    const mixFaultNode = `ns=1;s=${module.name}.MixFault`;
    
    module.alarms[overfillNode] = currentLevel > 950;
    module.alarms[mixFaultNode] = false; // Simulate occasional mix fault
  }

  private updateChromatographySimulation(module: ModuleState, deltaTime: number): void {
    const flowNode = `ns=1;s=${module.name}.Flow`;
    const uvNode = `ns=1;s=${module.name}.UV`;
    const pressureNode = `ns=1;s=${module.name}.Pressure`;
    const cvNode = `ns=1;s=${module.name}.CV`;

    const flowRate = module.parameters[flowNode] || 20;
    
    // Pressure increases with flow rate
    const targetPressure = 0.5 + (flowRate / 50) * 2.5; // Linear relationship
    const currentPressure = module.parameters[pressureNode] || 0.5;
    module.parameters[pressureNode] = SimulationUtils.addNoise(
      SimulationUtils.firstOrderLag(currentPressure, targetPressure, 10, deltaTime), 0.01
    );

    // UV signal simulation
    let uvValue = 0.05; // Baseline
    
    if (module.currentOperation === 'eluting') {
      // Generate Gaussian peak during elution
      const elutionTime = Date.now() % 30000; // 30s cycle
      uvValue = SimulationUtils.gaussianPeak(elutionTime, 15000, 5000, 1.0) + 0.05;
    }
    
    module.parameters[uvNode] = SimulationUtils.addNoise(uvValue, 0.001);

    // Column volumes (cumulative)
    const currentCV = module.parameters[cvNode] || 0;
    module.parameters[cvNode] = currentCV + (flowRate / 1000) * deltaTime; // Approximate CV calculation

    // Alarms
    const overPressureNode = `ns=1;s=${module.name}.OverPressure`;
    const uvHighNode = `ns=1;s=${module.name}.UVHigh`;
    
    module.alarms[overPressureNode] = module.parameters[pressureNode] > 3.5;
    module.alarms[uvHighNode] = module.parameters[uvNode] > 0.8;
  }

  private updateSterileFiltrationSimulation(module: ModuleState, deltaTime: number): void {
    const inletPressureNode = `ns=1;s=${module.name}.PIn`;
    const deltaPNode = `ns=1;s=${module.name}.DeltaP`;
    const flowNode = `ns=1;s=${module.name}.Flow`;

    const flowRate = module.parameters[flowNode] || 25;
    
    // Inlet pressure simulation
    const targetInletPressure = 1.0 + (flowRate / 50) * 0.8;
    const currentInletPressure = module.parameters[inletPressureNode] || 1.0;
    module.parameters[inletPressureNode] = SimulationUtils.addNoise(
      SimulationUtils.firstOrderLag(currentInletPressure, targetInletPressure, 15, deltaTime), 0.005
    );

    // Delta P increases with flow and fouling over time
    const baseDeltaP = (flowRate / 50) * 0.3;
    const foulingFactor = 1 + (Date.now() % 300000) / 300000 * 0.5; // Gradual fouling over 5 min
    const targetDeltaP = baseDeltaP * foulingFactor;
    
    const currentDeltaP = module.parameters[deltaPNode] || 0.1;
    module.parameters[deltaPNode] = SimulationUtils.addNoise(
      SimulationUtils.firstOrderLag(currentDeltaP, targetDeltaP, 20, deltaTime), 0.002
    );

    // Alarms
    const integrityFailNode = `ns=1;s=${module.name}.ITFail`;
    const deltaPHighNode = `ns=1;s=${module.name}.DeltaPHigh`;
    
    module.alarms[integrityFailNode] = false; // Set by integrity test
    module.alarms[deltaPHighNode] = module.parameters[deltaPNode] > 1.0;
  }

  private startSIPCycle(module: ModuleState): void {
    // Simulate SIP temperature ramp
    const tempNode = `ns=1;s=${module.name}.TemperaturePV`;
    setTimeout(() => {
      module.parameters[tempNode] = 121; // SIP temperature
      setTimeout(() => {
        module.parameters[tempNode] = 36.5; // Return to normal
        module.currentOperation = 'idle';
      }, 30000); // 30s SIP hold
    }, 10000); // 10s ramp time
  }

  private startFillOperation(module: ModuleState): void {
    // Fill operation will be handled in updateBufferPrepSimulation
    console.log(`Starting fill operation for ${module.name}`);
  }

  private startEluteOperation(module: ModuleState): void {
    // Elution will generate UV peak in updateChromatographySimulation
    console.log(`Starting elution for ${module.name}`);
  }

  private runIntegrityTest(module: ModuleState): void {
    // Simulate integrity test - randomly pass/fail
    const integrityFailNode = `ns=1;s=${module.name}.ITFail`;
    setTimeout(() => {
      module.alarms[integrityFailNode] = Math.random() > 0.9; // 10% failure rate
      module.currentOperation = 'idle';
      console.log(`Integrity test ${module.alarms[integrityFailNode] ? 'FAILED' : 'PASSED'} for ${module.name}`);
    }, 5000); // 5s test duration
  }

  private getDefaultValue(dataType: string, equipmentClass: string, paramName: string): any {
    // Equipment-specific defaults
    switch (equipmentClass) {
      case 'ReactorModule':
        switch (paramName) {
          case 'TemperatureSP': return 36.5;
          case 'TemperaturePV': return 25;
          case 'AgitatorRPM': return 800;
          case 'DO': return 50;
          case 'pH': return 7.0;
          case 'FoamLevel': return 5;
        }
        break;
      case 'BufferPrep':
        switch (paramName) {
          case 'Level': return 0;
          case 'pH': return 7.2;
          case 'Conductivity': return 12.5;
          case 'TemperaturePV': return 25;
        }
        break;
      case 'Chromatography':
        switch (paramName) {
          case 'FlowRate': return 20;
          case 'UV280': return 0.05;
          case 'Pressure': return 0.8;
          case 'ColumnVolume': return 0;
        }
        break;
      case 'SterileFiltration':
        switch (paramName) {
          case 'InletPressure': return 1.0;
          case 'DeltaP': return 0.1;
          case 'FlowRate': return 25;
        }
        break;
    }

    // Generic defaults by data type
    switch (dataType) {
      case 'Double': return 0.0;
      case 'Int32': return 0;
      case 'Boolean': return false;
      case 'String': return '';
      default: return null;
    }
  }
}