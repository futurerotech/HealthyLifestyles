/**
 * Editorially chosen extra guides for tools that fewer than 3 articles cite (internal-link
 * audit 2026-12-13). Used after the articles that cite the tool and before the
 * same-category fallback. Only existing, published article slugs; unknown slugs are ignored.
 */
export const TOOL_GUIDE_PICKS: Record<string, string[]> = {
  'water-intake-calculator': ['how-much-caffeine-is-too-much-per-day', 'how-to-build-a-meal-plan'],
  'muscle-preservation-calculator': ['how-much-protein-do-i-need', 'how-to-build-a-four-week-strength-training-program'],
  'alcohol-calorie-calculator': ['alcohol-units-calculator', 'how-many-calories-to-lose-weight'],
  'ffmi-calculator': ['lean-body-mass-calculator-guide', 'how-to-keep-muscle-while-losing-weight'],
  'running-pace-calculator': ['how-to-calculate-target-heart-rate-zones-karvonen', 'calories-burned-calculator-guide'],
  'vitamin-d-sun-calculator': ['what-is-an-anti-inflammatory-diet', 'how-to-keep-a-food-and-symptom-diary'],
  'diabetes-risk-calculator': ['what-does-your-waist-based-health-risk-level-mean', 'healthy-waist-to-height-ratio'],
  'lifestyle-age-test': ['what-does-your-healthspan-score-mean', 'how-to-reduce-sitting-time'],
};
