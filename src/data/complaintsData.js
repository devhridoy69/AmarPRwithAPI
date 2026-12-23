// Common Chief Complaints (C/C) in Standard Medical English with durations
export const COMMON_COMPLAINTS = [
  { en: 'Fever', bn: 'জ্বর', defaultDuration: '3 days' },
  { en: 'Cough', bn: 'কাশি', defaultDuration: '5 days' },
  { en: 'Runny nose & Sneezing', bn: 'সর্দি ও হাঁচি', defaultDuration: '4 days' },
  { en: 'Sore throat', bn: 'গলা ব্যথা', defaultDuration: '3 days' },
  { en: 'Headache', bn: 'মাথা ব্যথা', defaultDuration: '2 days' },
  { en: 'Abdominal pain', bn: 'পেটে ব্যথা', defaultDuration: '1 day' },
  { en: 'Acidity & Heartburn', bn: 'গ্যাস্ট্রিক ও বুক জ্বালা', defaultDuration: '7 days' },
  { en: 'Nausea & Vomiting', bn: 'বমি বমি ভাব ও বমি', defaultDuration: '1 day' },
  { en: 'Loose motion / Diarrhea', bn: 'পাতলা পায়খানা', defaultDuration: '2 days' },
  { en: 'Constipation', bn: 'কোষ্ঠকাঠিন্য', defaultDuration: '7 days' },
  { en: 'Low back pain', bn: 'কোমর ব্যথা', defaultDuration: '15 days' },
  { en: 'Joint pain & Swelling', bn: 'গিঁটে ব্যথা', defaultDuration: '1 month' },
  { en: 'Burning micturition', bn: 'প্রস্রাবে জ্বালাপোড়া', defaultDuration: '3 days' },
  { en: 'Shortness of breath', bn: 'শ্বাসকষ্ট', defaultDuration: '5 days' },
  { en: 'Chest pain', bn: 'বুকে ব্যথা', defaultDuration: '1 day' },
  { en: 'General weakness', bn: 'শারীরিক দুর্বলতা', defaultDuration: '15 days' },
  { en: 'Loss of appetite', bn: 'ক্ষুধামন্দা', defaultDuration: '7 days' },
  { en: 'Skin rash & Itching', bn: 'চুলকানি ও ফুসকুড়ি', defaultDuration: '5 days' },
  { en: 'Vertigo & Dizziness', bn: 'মাথা ঘোরা', defaultDuration: '3 days' },
  { en: 'Insomnia', bn: 'অনিদ্রা', defaultDuration: '15 days' },
  { en: 'High blood pressure', bn: 'উচ্চ রক্তচাপ', defaultDuration: '7 days' },
  { en: 'Elevated blood sugar', bn: 'রক্তে গ্লুকোজ বৃদ্ধি', defaultDuration: '1 month' }
];

// Common Past History entries (doctor can delete/add own; saved per doctor)
export const COMMON_PAST_HISTORY = [
  'Diabetes Mellitus', 'Hypertension', 'Bronchial Asthma', 'COPD',
  'Ischaemic Heart Disease', 'Heart Failure', 'Stroke', 'Chronic Kidney Disease',
  'Epilepsy', 'Pulmonary Tuberculosis', 'Hepatitis', 'Peptic Ulcer Disease',
  'Thyroid Disorder', 'Allergy', 'Previous Surgery', 'No significant past history'
];

export const COMPLAINT_DURATIONS = [
  '1 day', '2 days', '3 days', '4 days', '5 days', '7 days', '10 days', '15 days', '1 month', '2 months', '3 months', '6 months'
];
