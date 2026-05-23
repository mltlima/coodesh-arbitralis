import { describe, it, expect } from 'vitest';
import { safeParseInt, safeParseFloat } from './safe-parse.js';

describe('Safe Parsing Helpers', () => {
  describe('safeParseInt', () => {
    it('should parse a valid integer string successfully', () => {
      expect(safeParseInt('123', 500)).toBe(123);
      expect(safeParseInt('-45', 500)).toBe(-45);
      expect(safeParseInt('0', 500)).toBe(0);
    });

    it('should return the fallback value when value is undefined', () => {
      expect(safeParseInt(undefined, 500)).toBe(500);
    });

    it('should return the fallback value when value is a non-numeric string', () => {
      expect(safeParseInt('abc', 500)).toBe(500);
      expect(safeParseInt('12abc', 500)).toBe(12); // parseInt('12abc') parses to 12 in JS, which is valid, but let's test absolute invalid
      expect(safeParseInt('abc12', 500)).toBe(500);
    });

    it('should return the fallback value when value is an empty string', () => {
      expect(safeParseInt('', 500)).toBe(500);
    });
  });

  describe('safeParseFloat', () => {
    it('should parse a valid float string successfully', () => {
      expect(safeParseFloat('123.45', 0.2)).toBe(123.45);
      expect(safeParseFloat('-0.15', 0.2)).toBe(-0.15);
      expect(safeParseFloat('0', 0.2)).toBe(0);
    });

    it('should return the fallback value when value is undefined', () => {
      expect(safeParseFloat(undefined, 0.2)).toBe(0.2);
    });

    it('should return the fallback value when value is non-finite like Infinity', () => {
      expect(safeParseFloat('Infinity', 0.2)).toBe(0.2);
      expect(safeParseFloat('-Infinity', 0.2)).toBe(0.2);
      expect(safeParseFloat('abc', 0.2)).toBe(0.2);
    });
  });
});
