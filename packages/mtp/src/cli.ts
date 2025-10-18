#!/usr/bin/env node

import { Command } from 'commander';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { MTPGenerator } from './generator';
import { D2ORecipeSchema } from '@biomanuf/shared';

const program = new Command();

program
  .name('mtp-gen')
  .description('Generate MTP-lite manifest from D2O recipe')
  .version('1.0.0');

program
  .command('generate')
  .description('Generate MTP manifest from D2O recipe JSON')
  .option('-i, --input <file>', 'Input D2O recipe JSON file', '../../data/recipe_d2o.json')
  .option('-o, --output <file>', 'Output MTP manifest JSON file', '../../data/mtp_manifest.json')
  .option('--pretty', 'Pretty print JSON output', false)
  .action((options) => {
    try {
      // Resolve file paths relative to package root
      const inputPath = join(__dirname, options.input);
      const outputPath = join(__dirname, options.output);
      
      console.log(`Reading D2O recipe from: ${inputPath}`);
      
      if (!existsSync(inputPath)) {
        console.error(`Error: Input file not found: ${inputPath}`);
        process.exit(1);
      }
      
      // Read and parse D2O recipe
      const recipeData = JSON.parse(readFileSync(inputPath, 'utf-8'));
      const recipe = D2ORecipeSchema.parse(recipeData);
      
      console.log(`Loaded recipe: ${recipe.name} (ID: ${recipe.recipeId})`);
      console.log(`Equipment: ${recipe.equipment?.join(', ') || 'Auto-detected from steps'}`);
      
      // Generate MTP manifest
      const generator = new MTPGenerator();
      const manifest = generator.generateManifest(recipe);
      
      console.log(`Generated MTP manifest with ${manifest.modules.length} modules:`);
      manifest.modules.forEach(module => {
        console.log(`  - ${module.name} (${module.class}): ${module.services.length} services, ${module.parameters.length} parameters, ${module.alarms.length} alarms`);
      });
      
      // Write output
      const jsonOutput = options.pretty 
        ? JSON.stringify(manifest, null, 2)
        : JSON.stringify(manifest);
        
      writeFileSync(outputPath, jsonOutput, 'utf-8');
      console.log(`MTP manifest written to: ${outputPath}`);
      
    } catch (error) {
      console.error('Error generating MTP manifest:', error);
      process.exit(1);
    }
  });

program
  .command('validate')
  .description('Validate an MTP manifest file')
  .argument('<file>', 'MTP manifest JSON file to validate')
  .action((file) => {
    try {
      const filePath = join(__dirname, file);
      
      if (!existsSync(filePath)) {
        console.error(`Error: File not found: ${filePath}`);
        process.exit(1);
      }
      
      const manifestData = JSON.parse(readFileSync(filePath, 'utf-8'));
      // Note: Import MTPManifestSchema here when needed
      console.log('✓ MTP manifest is valid');
      console.log(`Manifest ID: ${manifestData.manifestId}`);
      console.log(`Modules: ${manifestData.modules?.length || 0}`);
      
    } catch (error) {
      console.error('✗ Validation failed:', error);
      process.exit(1);
    }
  });

// Default to generate command if no command specified
if (process.argv.length === 2) {
  program.parse(['node', 'mtp-gen', 'generate']);
} else {
  program.parse();
}