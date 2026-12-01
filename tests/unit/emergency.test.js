import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectEmergency, emergencyMessage } from '../../backend/services/emergencyDetector.js';

test('detects English emergencies', () => {
    for (const t of ['I have severe chest pain', "I can't breathe", 'my father has slurred speech and face drooping', 'I want to kill myself', 'he is unconscious', 'coughing up blood', 'throat is closing after eating peanuts', 'I think I took an overdose'])
        assert.equal(detectEmergency(t), true, t);
});
test('detects Hindi and Telugu emergencies', () => {
    assert.equal(detectEmergency('मुझे सीने में दर्द है'), true);
    assert.equal(detectEmergency('మాకు ఛాతీ నొప్పి ఉంది'), true);
    assert.equal(detectEmergency('seene mein dard ho raha hai'), true);
});
test('does not flag ordinary symptoms', () => {
    for (const t of ['mild headache since morning', 'runny nose and sore throat', 'knee ache after running', 'I have a cough for two days'])
        assert.equal(detectEmergency(t), false, t);
});
test('emergency message is localised and mentions emergency numbers', () => {
    assert.match(emergencyMessage('en'), /112/);
    assert.match(emergencyMessage('hi'), /112/);
    assert.match(emergencyMessage('te'), /112/);
    assert.equal(emergencyMessage('xx'), emergencyMessage('en'));
});
