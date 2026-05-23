import { describe, it, expect } from 'vitest';
import { LlmSimulatorService } from './llm-simulator.service.js';

describe('LlmSimulatorService', () => {
  describe('Constructor Validation', () => {
    it('should throw error if minDelayMs is NaN', () => {
      expect(() => {
        new LlmSimulatorService({ minDelayMs: NaN, maxDelayMs: 1000, failureRate: 0.1 });
      }).toThrow('Invalid minDelayMs: "NaN". Must be a finite number >= 0.');
    });

    it('should throw error if maxDelayMs is NaN', () => {
      expect(() => {
        new LlmSimulatorService({ minDelayMs: 100, maxDelayMs: NaN, failureRate: 0.1 });
      }).toThrow('Invalid maxDelayMs: "NaN". Must be a finite number >= 0.');
    });

    it('should throw error if minDelayMs > maxDelayMs', () => {
      expect(() => {
        new LlmSimulatorService({ minDelayMs: 500, maxDelayMs: 100, failureRate: 0.1 });
      }).toThrow('minDelayMs (500) cannot be greater than maxDelayMs (100).');
    });

    it('should throw error if failureRate is invalid (NaN, < 0, or > 1)', () => {
      expect(() => {
        new LlmSimulatorService({ minDelayMs: 100, maxDelayMs: 500, failureRate: NaN });
      }).toThrow('Invalid failureRate: "NaN". Must be a finite number between 0.0 and 1.0.');

      expect(() => {
        new LlmSimulatorService({ minDelayMs: 100, maxDelayMs: 500, failureRate: -0.1 });
      }).toThrow('Invalid failureRate: "-0.1". Must be a finite number between 0.0 and 1.0.');

      expect(() => {
        new LlmSimulatorService({ minDelayMs: 100, maxDelayMs: 500, failureRate: 1.5 });
      }).toThrow('Invalid failureRate: "1.5". Must be a finite number between 0.0 and 1.0.');
    });
  });

  describe('Processing Responses', () => {
    it('1. should return response with keyword "acordo"', async () => {
      const service = new LlmSimulatorService({ minDelayMs: 5, maxDelayMs: 10, failureRate: 0 });
      const response = await service.process('Quero propor um acordo para minha dívida');
      expect(response.text).toContain('negociar');
      expect(response.text).toContain('proposta de acordo');
    });

    it('2. should return response with keyword "juros"', async () => {
      const service = new LlmSimulatorService({ minDelayMs: 5, maxDelayMs: 10, failureRate: 0 });
      const response = await service.process('Quais são os juros cobrados no meu contrato?');
      expect(response.text).toContain('detalhes do seu contrato');
      expect(response.text).toContain('encargos aplicados');
    });

    it('3. should return response with keyword "prazo"', async () => {
      const service = new LlmSimulatorService({ minDelayMs: 5, maxDelayMs: 10, failureRate: 0 });
      const response = await service.process('Preciso parcelar a minha parcela em atraso');
      expect(response.text).toContain('opções de parcelamento');
      expect(response.text).toContain('extensão de prazo');
    });

    it('4. should return default response (no keywords)', async () => {
      const service = new LlmSimulatorService({ minDelayMs: 5, maxDelayMs: 10, failureRate: 0 });
      const response = await service.process('Oi, tudo bem?');
      expect(response.text).toContain('Iaxi');
      expect(response.text).toContain('Arbitralis');
    });
  });

  describe('Latency and Failure behavior', () => {
    it('5. should respect configured latency range', async () => {
      const minDelayMs = 15;
      const maxDelayMs = 30;
      const service = new LlmSimulatorService({ minDelayMs, maxDelayMs, failureRate: 0 });

      const response = await service.process('Oi');
      expect(response.latencyMs).toBeGreaterThanOrEqual(minDelayMs);
      expect(response.latencyMs).toBeLessThanOrEqual(maxDelayMs);
    });

    it('6. should never fail when failureRate is 0', async () => {
      const service = new LlmSimulatorService({ minDelayMs: 1, maxDelayMs: 2, failureRate: 0 });

      // Run 50 times to check robustness
      const promises = Array.from({ length: 50 }).map(() => service.process('teste'));
      const results = await Promise.all(promises);

      expect(results).toHaveLength(50);
      results.forEach((res) => {
        expect(res.text).toBeDefined();
        expect(res.latencyMs).toBeDefined();
      });
    });

    it('7. should always fail when failureRate is 1', async () => {
      const service = new LlmSimulatorService({ minDelayMs: 1, maxDelayMs: 2, failureRate: 1 });

      await expect(service.process('teste')).rejects.toThrow('LLM request failed: service timeout (simulated)');
    });

    it('8. should return exact latency when minDelayMs equals maxDelayMs', async () => {
      const service = new LlmSimulatorService({ minDelayMs: 10, maxDelayMs: 10, failureRate: 0 });
      const response = await service.process('teste');
      expect(response.latencyMs).toBe(10);
    });
  });
});
