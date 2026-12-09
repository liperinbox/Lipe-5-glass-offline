import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_PRESETS,
  VALID_CARD_PRESET_IDS,
  getCardPreset,
} from './cardManagement';
import { getCard3DSurface } from '../components/RealisticCard3D';

test('blood gradient red credit and debit presets are registered', () => {
  assert.equal(VALID_CARD_PRESET_IDS.has('credit-blood'), true);
  assert.equal(VALID_CARD_PRESET_IDS.has('debit-blood'), true);

  const creditBlood = getCardPreset('credit-blood');
  const debitBlood = getCardPreset('debit-blood');

  assert.ok(creditBlood);
  assert.ok(debitBlood);
  assert.equal(creditBlood.kind, 'credit');
  assert.equal(debitBlood.kind, 'debit');
  assert.equal(creditBlood.themeKey, 'blood');
  assert.equal(debitBlood.themeKey, 'blood');

  assert.equal(
    CARD_PRESETS.some((p) => p.id === 'credit-blood'),
    true
  );
  assert.equal(
    CARD_PRESETS.some((p) => p.id === 'debit-blood'),
    true
  );
});

test('blood gradient red 3D card surface uses blood red gradient', () => {
  const creditSurface = getCard3DSurface('credit-blood');
  const debitSurface = getCard3DSurface('debit-blood');

  assert.match(creditSurface.gradient, /^linear-gradient\(/);
  assert.match(creditSurface.gradient, /#dc1c2e/i);
  assert.match(creditSurface.gradient, /#3d0308/i);
  assert.equal(creditSurface.textColor, '#ffffff');
  assert.equal(debitSurface.gradient, creditSurface.gradient);
});
