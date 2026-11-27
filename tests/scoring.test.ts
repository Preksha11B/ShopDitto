import test from 'node:test';
import assert from 'node:assert/strict';

import { getWeights, scoreProduct } from '../src/backend/scoring.ts';

const CATEGORIES = [
  'laptop', 'phone', 'tv', 'camera', 'earbuds', 'watch',
  'fashion', 'beauty',
  'appliance', 'home',
  'books', 'other', ''
];

test('getWeights sums to exactly 1.0 for all categories', () => {
  for (const cat of CATEGORIES) {
    const weights = getWeights(cat);
    const sum = Object.values(weights).reduce((a, b) => a + b, 0);
    assert.ok(
      Math.abs(sum - 1.0) < 1e-6,
      `Weights for category "${cat}" sum to ${sum}, expected 1.0`
    );
  }
});

test('getWeights has non-negative weights and all expected keys', () => {
  const expectedKeys = [
    'preference', 'price', 'review', 'spec',
    'twinCompat', 'memory', 'context', 'availability'
  ];

  for (const cat of CATEGORIES) {
    const weights = getWeights(cat);
    for (const key of expectedKeys) {
      assert.ok(key in weights, `Missing weight key "${key}" in category "${cat}"`);
      const val = (weights as any)[key];
      assert.ok(val >= 0 && val <= 1, `Weight "${key}" for category "${cat}" is out of bounds: ${val}`);
    }
  }
});

test('scoreProduct bounds score strictly within 0-100', () => {
  const mockProduct = {
    id: 'prod-1',
    name: 'Lenovo IdeaPad Gaming 3',
    category: 'laptop',
    brand: 'Lenovo',
    specs: JSON.stringify({ ram: '16GB', storage: '512GB' }),
    basePrice: 60000,
    rating: 4.5,
    reviewCount: 1000,
    sentimentScore: 0.8,
    tags: JSON.stringify(['gaming']),
    platformPrices: [
      { platform: 'amazon', price: 60000, mrp: 75000, discount: 20, inStock: true, deliveryDays: 2 },
    ],
  };

  const mockCtx = {
    twin: {
      shoppingStyle: 'value_seeker',
      budgetFlexibility: 0.5,
      priceSensitivity: 0.7,
      brandLoyalty: 0.8,
      impulseTendency: 0.3,
      reviewReliance: 0.8,
      technologyAdoption: 0.8,
      sustainabilityWeight: 0.4,
      decisionSpeed: 0.5,
    },
    memories: [
      { type: 'long_term', category: 'brand', key: 'preferred_brand', value: 'Lenovo', confidence: 0.9, weight: 1.0 }
    ],
    budget: 70000,
    preferredCategories: ['laptop'],
    preferredBrands: ['Lenovo'],
    intent: 'recommendation',
  };

  const result = scoreProduct(mockProduct as any, mockCtx as any);
  assert.ok(result.score >= 0 && result.score <= 100, `Score ${result.score} outside 0-100`);
  assert.equal(result.bestPlatform.platform, 'amazon');
  assert.ok(result.breakdown.spec >= 0 && result.breakdown.spec <= 100);
  assert.ok(result.breakdown.price >= 0 && result.breakdown.price <= 100);
});

test('scoreProduct bounds extreme edge cases within 0-100', () => {
  const minProduct = {
    id: 'prod-min',
    name: 'Minimal Item',
    category: 'unknown',
    brand: 'None',
    specs: JSON.stringify({}),
    basePrice: 100000,
    rating: 0,
    reviewCount: 0,
    sentimentScore: -1,
    tags: JSON.stringify([]),
    platformPrices: [
      { platform: 'amazon', price: 100000, mrp: 100000, discount: 0, inStock: false, deliveryDays: 14 },
    ],
  };

  const emptyCtx = {
    twin: null,
    memories: [],
    intent: 'general',
  };

  const resultMin = scoreProduct(minProduct as any, emptyCtx as any);
  assert.ok(resultMin.score >= 0 && resultMin.score <= 100, `Min score ${resultMin.score} outside 0-100`);
});
