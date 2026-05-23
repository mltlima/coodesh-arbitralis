export interface LlmResponse {
  text: string; // Texto da resposta gerada
  latencyMs: number; // Quanto tempo levou (para log de observabilidade)
}

export interface LlmSimulatorConfig {
  minDelayMs: number;
  maxDelayMs: number;
  failureRate: number;
}

export class LlmSimulatorService {
  private minDelayMs: number;
  private maxDelayMs: number;
  private failureRate: number;

  constructor(config: LlmSimulatorConfig) {
    const { minDelayMs, maxDelayMs, failureRate } = config;

    // Validate minDelayMs
    if (typeof minDelayMs !== 'number' || Number.isNaN(minDelayMs) || !Number.isFinite(minDelayMs) || minDelayMs < 0) {
      throw new Error(`Invalid minDelayMs: "${minDelayMs}". Must be a finite number >= 0.`);
    }

    // Validate maxDelayMs
    if (typeof maxDelayMs !== 'number' || Number.isNaN(maxDelayMs) || !Number.isFinite(maxDelayMs) || maxDelayMs < 0) {
      throw new Error(`Invalid maxDelayMs: "${maxDelayMs}". Must be a finite number >= 0.`);
    }

    // Validate minDelayMs <= maxDelayMs
    if (minDelayMs > maxDelayMs) {
      throw new Error(`minDelayMs (${minDelayMs}) cannot be greater than maxDelayMs (${maxDelayMs}).`);
    }

    // Validate failureRate
    if (
      typeof failureRate !== 'number' ||
      Number.isNaN(failureRate) ||
      !Number.isFinite(failureRate) ||
      failureRate < 0 ||
      failureRate > 1
    ) {
      throw new Error(`Invalid failureRate: "${failureRate}". Must be a finite number between 0.0 and 1.0.`);
    }

    this.minDelayMs = minDelayMs;
    this.maxDelayMs = maxDelayMs;
    this.failureRate = failureRate;
  }

  /**
   * Simulates an HTTP request to the LLM.
   * Calculates a random delay, waits, and either returns the response or fails based on failureRate.
   */
  async process(messageBody: string): Promise<LlmResponse> {
    // Generate latency in range [minDelayMs, maxDelayMs]
    const latencyMs =
      this.minDelayMs === this.maxDelayMs
        ? this.minDelayMs
        : Math.floor(Math.random() * (this.maxDelayMs - this.minDelayMs + 1)) + this.minDelayMs;

    // Wait for the simulated latency
    await new Promise((resolve) => setTimeout(resolve, latencyMs));

    // Throw simulated error based on failureRate
    if (Math.random() < this.failureRate) {
      throw new Error('LLM request failed: service timeout (simulated)');
    }

    // Determine the response based on keywords in messageBody
    const bodyLower = messageBody.toLowerCase();
    let text = '';

    if (bodyLower.includes('acordo') || bodyLower.includes('pagar') || bodyLower.includes('boleto')) {
      text = 'Entendi que você deseja negociar. Posso gerar uma proposta de acordo com condições facilitadas. Deseja prosseguir?';
    } else if (bodyLower.includes('dúvida') || bodyLower.includes('juros') || bodyLower.includes('contrato')) {
      text = 'Vou analisar os detalhes do seu contrato e os encargos aplicados. Em instantes terei uma posição.';
    } else if (bodyLower.includes('prazo') || bodyLower.includes('parcela') || bodyLower.includes('atraso')) {
      text = 'Compreendo a situação. Posso verificar opções de parcelamento e extensão de prazo para você.';
    } else {
      text = 'Olá! Sou a Iaxi, assistente da Arbitralis. Recebi sua mensagem e estou processando. Como posso ajudar?';
    }

    return {
      text,
      latencyMs,
    };
  }
}
