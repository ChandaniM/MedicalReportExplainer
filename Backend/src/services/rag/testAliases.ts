/**
 * Test names often printed on Indian lab reports that MedlinePlus does not use, mapped to the
 * MedlinePlus page that explains them. Only add a name when the page truly explains that test;
 * names without a page are left out on purpose (the app then says "ask your doctor").
 * Keys are written as they appear on reports; they are normalized the same way as report names.
 */
export const REPORT_NAME_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  // White blood cells
  TLC: 'white-blood-count-wbc',
  'Total Leucocyte Count': 'white-blood-count-wbc',
  'Total Leukocyte Count': 'white-blood-count-wbc',
  DLC: 'blood-differential',
  'Differential Leucocyte Count': 'blood-differential',
  'Differential Count': 'blood-differential',
  Neutrophils: 'blood-differential',
  Lymphocytes: 'blood-differential',
  Monocytes: 'blood-differential',
  Eosinophils: 'blood-differential',
  Basophils: 'blood-differential',
  // Red cell indices
  MCH: 'red-blood-cell-rbc-indices',
  MCHC: 'red-blood-cell-rbc-indices',
  'RDW-CV': 'rdw-red-cell-distribution-width',
  'RDW-SD': 'rdw-red-cell-distribution-width',
  // Blood sugar
  FBS: 'blood-glucose-test',
  PPBS: 'blood-glucose-test',
  RBS: 'blood-glucose-test',
  'Glucose Fasting': 'blood-glucose-test',
  'Glucose PP': 'blood-glucose-test',
  'Post Prandial Blood Sugar': 'blood-glucose-test',
  'Blood Sugar Fasting': 'blood-glucose-test',
  // Lipids
  'Total Cholesterol': 'cholesterol-levels',
  'HDL Cholesterol': 'cholesterol-levels',
  'LDL Cholesterol': 'cholesterol-levels',
  'VLDL Cholesterol': 'cholesterol-levels',
  HDL: 'cholesterol-levels',
  LDL: 'cholesterol-levels',
  VLDL: 'cholesterol-levels',
  // Thyroid
  FT3: 'triiodothyronine-t3-tests',
  'Free T3': 'triiodothyronine-t3-tests',
  FT4: 'thyroxine-t4-test',
  'Free T4': 'thyroxine-t4-test',
  // Kidney: Indian labs report blood urea; the BUN page explains this same waste product.
  'Blood Urea': 'bun-blood-urea-nitrogen',
  Urea: 'bun-blood-urea-nitrogen',
  // Vitamins
  'Vitamin B12': 'vitamin-b-test',
  'Vitamin D3': 'vitamin-d-test',
  '25-OH Vitamin D': 'vitamin-d-test',
  '25 Hydroxy Vitamin D': 'vitamin-d-test',
});
