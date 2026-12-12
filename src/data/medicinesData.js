// Commonly prescribed medicines in Bangladesh & South Asia (offline fallback list; the live database is much larger)
export const COMMON_MEDICINES = [
  // Antipyretics / Pain Relief
  {
    id: 'med-1',
    brandName: 'Napa',
    genericName: 'Paracetamol',
    type: 'Tab',
    strength: '500 mg',
    category: 'Antipyretic',
    defaultDosage: '1+1+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'ভরা পেটে (জ্বর বা ব্যথার সময়)',
    defaultDuration: '৩ দিন'
  },
  {
    id: 'med-2',
    brandName: 'Napa Extra',
    genericName: 'Paracetamol + Caffeine',
    type: 'Tab',
    strength: '500 mg + 65 mg',
    category: 'Pain Relief',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পরে',
    defaultDuration: '৩ দিন'
  },
  {
    id: 'med-3',
    brandName: 'Napa Extend',
    genericName: 'Paracetamol (Extended Release)',
    type: 'Tab',
    strength: '665 mg',
    category: 'Pain Relief',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পরে (৮ ঘন্টা পর পর)',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-4',
    brandName: 'Napa Syrup',
    genericName: 'Paracetamol',
    type: 'Syp',
    strength: '120 mg / 5 ml',
    category: 'Pediatric',
    defaultDosage: '1+1+1',
    defaultUnit: 'চামচ (1 Teaspoon)',
    defaultInstruction: 'খাবার পরে (জ্বর থাকলে)',
    defaultDuration: '৩ দিন'
  },
  {
    id: 'med-5',
    brandName: 'Napa Drop',
    genericName: 'Paracetamol',
    type: 'Drop',
    strength: '80 mg / 0.8 ml',
    category: 'Pediatric',
    defaultDosage: '1/2+1/2+1/2',
    defaultUnit: '১/২ চামচ / ড্রপ',
    defaultInstruction: 'জ্বর থাকলে খাওয়াবেন',
    defaultDuration: '৩ দিন'
  },
  {
    id: 'med-6',
    brandName: 'Ace',
    genericName: 'Paracetamol',
    type: 'Tab',
    strength: '500 mg',
    category: 'Antipyretic',
    defaultDosage: '1+1+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পরে',
    defaultDuration: '৩ দিন'
  },
  {
    id: 'med-7',
    brandName: 'Ace Plus',
    genericName: 'Paracetamol + Caffeine',
    type: 'Tab',
    strength: '500 mg + 65 mg',
    category: 'Pain Relief',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পরে',
    defaultDuration: '৩ দিন'
  },

  // Gastric / PPI / Antacid
  {
    id: 'med-8',
    brandName: 'Seclo',
    genericName: 'Omeprazole',
    type: 'Cap',
    strength: '20 mg',
    category: 'Gastric/PPI',
    defaultDosage: '1+0+1',
    defaultUnit: 'Capsule',
    defaultInstruction: 'খাবার ২০ মিনিট আগে',
    defaultDuration: '১৪ দিন'
  },
  {
    id: 'med-9',
    brandName: 'Losectil',
    genericName: 'Omeprazole',
    type: 'Cap',
    strength: '20 mg',
    category: 'Gastric/PPI',
    defaultDosage: '1+0+1',
    defaultUnit: 'Capsule',
    defaultInstruction: 'খাবার ২০ মিনিট আগে',
    defaultDuration: '১৪ দিন'
  },
  {
    id: 'med-10',
    brandName: 'Maxpro',
    genericName: 'Esomeprazole',
    type: 'Tab',
    strength: '20 mg',
    category: 'Gastric/PPI',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার ২০ মিনিট আগে',
    defaultDuration: '১৪ দিন'
  },
  {
    id: 'med-11',
    brandName: 'Maxpro',
    genericName: 'Esomeprazole',
    type: 'Tab',
    strength: '40 mg',
    category: 'Gastric/PPI',
    defaultDosage: '1+0+0',
    defaultUnit: 'Tablet',
    defaultInstruction: 'সকালে খালি পেটে',
    defaultDuration: '১৪ দিন'
  },
  {
    id: 'med-12',
    brandName: 'Sergel',
    genericName: 'Esomeprazole',
    type: 'Cap',
    strength: '20 mg',
    category: 'Gastric/PPI',
    defaultDosage: '1+0+1',
    defaultUnit: 'Capsule',
    defaultInstruction: 'খাবার ২০ মিনিট আগে',
    defaultDuration: '১৪ দিন'
  },
  {
    id: 'med-13',
    brandName: 'Pantonix',
    genericName: 'Pantoprazole',
    type: 'Tab',
    strength: '20 mg',
    category: 'Gastric/PPI',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার ২০ মিনিট আগে',
    defaultDuration: '১৪ দিন'
  },
  {
    id: 'med-14',
    brandName: 'Finix',
    genericName: 'Rabeprazole',
    type: 'Tab',
    strength: '20 mg',
    category: 'Gastric/PPI',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার ২০ মিনিট আগে',
    defaultDuration: '১৪ দিন'
  },
  {
    id: 'med-15',
    brandName: 'Entacyd Plus',
    genericName: 'Magaldrate + Simethicone',
    type: 'Syp',
    strength: '480 mg + 20 mg / 5 ml',
    category: 'Antacid',
    defaultDosage: '1+1+1',
    defaultUnit: '২ চামচ (2 Teaspoon)',
    defaultInstruction: 'খাবার ১ ঘন্টা পরে',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-16',
    brandName: 'Gaviscon',
    genericName: 'Sodium Alginate + Sodium Bicarbonate',
    type: 'Syp',
    strength: 'Oral Suspension',
    category: 'Antacid',
    defaultDosage: '1+1+1',
    defaultUnit: '২ চামচ / ১/২ কাপ পানিতে',
    defaultInstruction: 'খাবারের পর এবং রাতে শোবার আগে',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-17',
    brandName: 'Oral Saline (ORS)',
    genericName: 'Oral Rehydration Salts',
    type: 'Sachet',
    strength: 'Standard Sachet',
    category: 'Electrolyte',
    defaultDosage: '1+1+1',
    defaultUnit: '১/২ কাপ (Half Cup) পানিতে',
    defaultInstruction: 'আধা লিটার ফুটানো ঠাণ্ডা পানিতে মিশিয়ে খাবেন',
    defaultDuration: '৩ দিন'
  },

  // Antihistamines & Allergy
  {
    id: 'med-18',
    brandName: 'Alatrol',
    genericName: 'Cetirizine Hydrochloride',
    type: 'Tab',
    strength: '10 mg',
    category: 'Antihistamine',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে শোবার আগে',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-19',
    brandName: 'Fexo',
    genericName: 'Fexofenadine HCl',
    type: 'Tab',
    strength: '120 mg',
    category: 'Antihistamine',
    defaultDosage: '1+0+0',
    defaultUnit: 'Tablet',
    defaultInstruction: 'সকালে খাবার পর',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-20',
    brandName: 'Fexo',
    genericName: 'Fexofenadine HCl',
    type: 'Tab',
    strength: '180 mg',
    category: 'Antihistamine',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে খাবার পর',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-21',
    brandName: 'Bilash',
    genericName: 'Bilastine',
    type: 'Tab',
    strength: '20 mg',
    category: 'Antihistamine',
    defaultDosage: '1+0+0',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার ১ ঘন্টা পূর্বে খালি পেটে',
    defaultDuration: '১০ দিন'
  },
  {
    id: 'med-22',
    brandName: 'Rupafin',
    genericName: 'Rupatadine',
    type: 'Tab',
    strength: '10 mg',
    category: 'Antihistamine',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে খাবার পর',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-23',
    brandName: 'Deslor',
    genericName: 'Desloratadine',
    type: 'Tab',
    strength: '5 mg',
    category: 'Antihistamine',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে খাবার পর',
    defaultDuration: '৭ দিন'
  },

  // Respiratory / Cough / Asthma
  {
    id: 'med-24',
    brandName: 'Montene',
    genericName: 'Montelukast Sodium',
    type: 'Tab',
    strength: '10 mg',
    category: 'Respiratory',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে খাবার পর',
    defaultDuration: '১ মাস'
  },
  {
    id: 'med-25',
    brandName: 'Odmon',
    genericName: 'Montelukast Sodium',
    type: 'Tab',
    strength: '10 mg',
    category: 'Respiratory',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে খাবার পর',
    defaultDuration: '১ মাস'
  },
  {
    id: 'med-26',
    brandName: 'Tofen',
    genericName: 'Ketotifen',
    type: 'Syp',
    strength: '1 mg / 5 ml',
    category: 'Respiratory',
    defaultDosage: '1+0+1',
    defaultUnit: '১ চামচ (1 Teaspoon)',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '১০ দিন'
  },
  {
    id: 'med-27',
    brandName: 'Adrylex Syrup',
    genericName: 'Dextromethorphan + Phenylephrine',
    type: 'Syp',
    strength: 'Cough Syrup',
    category: 'Respiratory',
    defaultDosage: '1+1+1',
    defaultUnit: '১/২ কাপ কুসুম গরম পানিতে ২ চামচ',
    defaultInstruction: 'খাবার পর কুসুম গরম পানি সহ',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-28',
    brandName: 'Tuspel Syrup',
    genericName: 'Guaifenesin + Bromhexine',
    type: 'Syp',
    strength: 'Expectorant',
    category: 'Respiratory',
    defaultDosage: '1+1+1',
    defaultUnit: '২ চামচ',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-29',
    brandName: 'Ventolin Inhaler',
    genericName: 'Salbutamol',
    type: 'Inhaler',
    strength: '100 mcg / puff',
    category: 'Respiratory',
    defaultDosage: '2 Puffs',
    defaultUnit: 'Puff (চাপ)',
    defaultInstruction: 'শ্বাসকষ্টের সময় ২ চাপ করে',
    defaultDuration: 'প্রয়োজনে (SOS)'
  },
  {
    id: 'med-30',
    brandName: 'Seretide Evohaler',
    genericName: 'Salmeterol + Fluticasone',
    type: 'Inhaler',
    strength: '25/125 mcg',
    category: 'Respiratory',
    defaultDosage: '2+0+2',
    defaultUnit: 'Puff (২ চাপ)',
    defaultInstruction: 'সকাল ও রাতে কুলি করে নেবেন',
    defaultDuration: 'চলবে'
  },

  // Antibiotics
  {
    id: 'med-31',
    brandName: 'Azith',
    genericName: 'Azithromycin',
    type: 'Tab',
    strength: '500 mg',
    category: 'Antibiotic',
    defaultDosage: '1+0+0',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার ১ ঘন্টা আগে বা ২ ঘন্টা পরে',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-32',
    brandName: 'Zimax',
    genericName: 'Azithromycin',
    type: 'Tab',
    strength: '500 mg',
    category: 'Antibiotic',
    defaultDosage: '1+0+0',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার ১ ঘন্টা আগে',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-33',
    brandName: 'Cef-3',
    genericName: 'Cefixime',
    type: 'Cap',
    strength: '200 mg',
    category: 'Antibiotic',
    defaultDosage: '1+0+1',
    defaultUnit: 'Capsule',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-34',
    brandName: 'Cef-3',
    genericName: 'Cefixime',
    type: 'Cap',
    strength: '400 mg',
    category: 'Antibiotic',
    defaultDosage: '1+0+0',
    defaultUnit: 'Capsule',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-35',
    brandName: 'Moxaclav',
    genericName: 'Amoxicillin + Clavulanic Acid',
    type: 'Tab',
    strength: '625 mg',
    category: 'Antibiotic',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার সাথে বা খাবার পর',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-36',
    brandName: 'Ciprocin',
    genericName: 'Ciprofloxacin',
    type: 'Tab',
    strength: '500 mg',
    category: 'Antibiotic',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পর প্রচুর পানি পান করবেন',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-37',
    brandName: 'Neoflox',
    genericName: 'Ciprofloxacin',
    type: 'Tab',
    strength: '500 mg',
    category: 'Antibiotic',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-38',
    brandName: 'Flagyl',
    genericName: 'Metronidazole',
    type: 'Tab',
    strength: '400 mg',
    category: 'Antiprotozoal',
    defaultDosage: '1+1+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-39',
    brandName: 'Amodis',
    genericName: 'Metronidazole',
    type: 'Tab',
    strength: '400 mg',
    category: 'Antiprotozoal',
    defaultDosage: '1+1+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-40',
    brandName: 'Furotil',
    genericName: 'Cefuroxime Axetil',
    type: 'Tab',
    strength: '500 mg',
    category: 'Antibiotic',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '৭ দিন'
  },

  // Pain / NSAIDs / Muscle Relaxants
  {
    id: 'med-41',
    brandName: 'Clofenac',
    genericName: 'Diclofenac Sodium',
    type: 'Tab',
    strength: '50 mg',
    category: 'NSAID',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'অবশ্যই ভরা পেটে খাবেন',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-42',
    brandName: 'Napryn',
    genericName: 'Naproxen Sodium',
    type: 'Tab',
    strength: '500 mg',
    category: 'NSAID',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'ভরা পেটে অ্যান্টাসিড সহ',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-43',
    brandName: 'Torax',
    genericName: 'Ketorolac Tromethamine',
    type: 'Tab',
    strength: '10 mg',
    category: 'NSAID',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'তীব্র ব্যথায় ভরা পেটে',
    defaultDuration: '৩ দিন'
  },
  {
    id: 'med-44',
    brandName: 'Beklo',
    genericName: 'Baclofen',
    type: 'Tab',
    strength: '10 mg',
    category: 'Muscle Relaxant',
    defaultDosage: '1/2+0+1/2',
    defaultUnit: '১/২ Tablet (আধ খানা)',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-45',
    brandName: 'Myolax',
    genericName: 'Tolperisone HCl',
    type: 'Tab',
    strength: '50 mg',
    category: 'Muscle Relaxant',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '৭ দিন'
  },

  // Vitamins, Minerals & Supplements
  {
    id: 'med-46',
    brandName: 'Bicozin',
    genericName: 'Vitamin B-Complex + Zinc',
    type: 'Syp',
    strength: 'Syrup 200 ml',
    category: 'Vitamin',
    defaultDosage: '1+0+1',
    defaultUnit: '২ চামচ (2 Teaspoon)',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '১ মাস'
  },
  {
    id: 'med-47',
    brandName: 'Neuro-B',
    genericName: 'Vitamin B1 + B6 + B12',
    type: 'Tab',
    strength: 'Standard',
    category: 'Vitamin',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '১ মাস'
  },
  {
    id: 'med-48',
    brandName: 'Calbo-D',
    genericName: 'Calcium Carbonate + Vitamin D3',
    type: 'Tab',
    strength: '500 mg + 200 IU',
    category: 'Supplement',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'দুপুরে বা রাতে খাবার পর',
    defaultDuration: '১ মাস'
  },
  {
    id: 'med-49',
    brandName: 'Coralcal-D',
    genericName: 'Calcium Orotate + Vitamin D3',
    type: 'Tab',
    strength: 'Coral Calcium 500mg',
    category: 'Supplement',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার পর',
    defaultDuration: '১ মাস'
  },
  {
    id: 'med-50',
    brandName: 'D-Rise',
    genericName: 'Cholecalciferol (Vit D3)',
    type: 'Cap',
    strength: '40,000 IU',
    category: 'Supplement',
    defaultDosage: 'সপ্তাহে ১টি',
    defaultUnit: 'Capsule',
    defaultInstruction: 'প্রতি সপ্তাহে ১টি করে দুধের সাথে',
    defaultDuration: '৮ সপ্তাহ'
  },
  {
    id: 'med-51',
    brandName: 'Ceevit',
    genericName: 'Vitamin C (Ascorbic Acid)',
    type: 'Tab',
    strength: '250 mg',
    category: 'Vitamin',
    defaultDosage: '1+0+1',
    defaultUnit: 'চুষে খাবেন (Chewable)',
    defaultInstruction: 'খাবার পর চুষে খাবেন',
    defaultDuration: '১৫ দিন'
  },
  {
    id: 'med-52',
    brandName: 'Aristovit M',
    genericName: 'Multivitamin with Minerals',
    type: 'Tab',
    strength: 'Silver formula',
    category: 'Vitamin',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে খাবার পর',
    defaultDuration: '১ মাস'
  },

  // Cardiovascular & Hypertension
  {
    id: 'med-53',
    brandName: 'Bizoran',
    genericName: 'Amlodipine + Olmesartan',
    type: 'Tab',
    strength: '5/20 mg',
    category: 'Cardiovascular',
    defaultDosage: '1+0+0',
    defaultUnit: 'Tablet',
    defaultInstruction: 'প্রতিদিন সকালে নির্দিষ্ট সময়ে',
    defaultDuration: 'চলবে'
  },
  {
    id: 'med-54',
    brandName: 'Angilock',
    genericName: 'Losartan Potassium',
    type: 'Tab',
    strength: '50 mg',
    category: 'Cardiovascular',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে খাবার পর',
    defaultDuration: 'চলবে'
  },
  {
    id: 'med-55',
    brandName: 'Camlosan',
    genericName: 'Amlodipine Besilate',
    type: 'Tab',
    strength: '5 mg',
    category: 'Cardiovascular',
    defaultDosage: '1+0+0',
    defaultUnit: 'Tablet',
    defaultInstruction: 'সকালে খাবার পর',
    defaultDuration: 'চলবে'
  },
  {
    id: 'med-56',
    brandName: 'Bisocor',
    genericName: 'Bisoprolol Fumarate',
    type: 'Tab',
    strength: '2.5 mg',
    category: 'Cardiovascular',
    defaultDosage: '1/2+0+0',
    defaultUnit: '১/২ Tablet',
    defaultInstruction: 'সকালে খাবার পর',
    defaultDuration: 'চলবে'
  },
  {
    id: 'med-57',
    brandName: 'Rosuva',
    genericName: 'Rosuvastatin',
    type: 'Tab',
    strength: '10 mg',
    category: 'Cardiovascular',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে ঘুমানোর আগে',
    defaultDuration: 'চলবে'
  },
  {
    id: 'med-58',
    brandName: 'Atova',
    genericName: 'Atorvastatin',
    type: 'Tab',
    strength: '10 mg',
    category: 'Cardiovascular',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে খাবার পর',
    defaultDuration: 'চলবে'
  },
  {
    id: 'med-59',
    brandName: 'Ecosprin',
    genericName: 'Aspirin (Gastro-resistant)',
    type: 'Tab',
    strength: '75 mg',
    category: 'Cardiovascular',
    defaultDosage: '0+1+0',
    defaultUnit: 'Tablet',
    defaultInstruction: 'দুপুরে ভরা পেটে এক গ্লাস পানি সহ',
    defaultDuration: 'চলবে'
  },

  // Diabetes
  {
    id: 'med-60',
    brandName: 'Comprid',
    genericName: 'Metformin Hydrochloride',
    type: 'Tab',
    strength: '500 mg',
    category: 'Diabetic',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার সাথে বা খাবার পর',
    defaultDuration: 'চলবে'
  },
  {
    id: 'med-61',
    brandName: 'Metfo-XR',
    genericName: 'Metformin XR',
    type: 'Tab',
    strength: '1000 mg',
    category: 'Diabetic',
    defaultDosage: '0+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'রাতে ভরা পেটে',
    defaultDuration: 'চলবে'
  },
  {
    id: 'med-62',
    brandName: 'Galvus Met',
    genericName: 'Vildagliptin + Metformin',
    type: 'Tab',
    strength: '50/500 mg',
    category: 'Diabetic',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার সাথে',
    defaultDuration: 'চলবে'
  },
  {
    id: 'med-63',
    brandName: 'Secrin',
    genericName: 'Glimepiride',
    type: 'Tab',
    strength: '1 mg',
    category: 'Diabetic',
    defaultDosage: '1+0+0',
    defaultUnit: 'Tablet',
    defaultInstruction: 'সকালে নাস্তার পূর্বে',
    defaultDuration: 'চলবে'
  },

  // Anti-emetic / Nausea
  {
    id: 'med-64',
    brandName: 'Motigut',
    genericName: 'Domperidone',
    type: 'Tab',
    strength: '10 mg',
    category: 'Anti-emetic',
    defaultDosage: '1+1+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার ১৫ মিনিট পূর্বে',
    defaultDuration: '৫ দিন'
  },
  {
    id: 'med-65',
    brandName: 'Onsat',
    genericName: 'Ondansetron',
    type: 'Tab',
    strength: '8 mg',
    category: 'Anti-emetic',
    defaultDosage: '1+0+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'খাবার ২০ মিনিট আগে',
    defaultDuration: '৩ দিন'
  },

  // Antispasmodic / Abdominal Cramp
  {
    id: 'med-66',
    brandName: 'Alverin',
    genericName: 'Alverine Citrate',
    type: 'Cap',
    strength: '60 mg',
    category: 'Antispasmodic',
    defaultDosage: '1+1+1',
    defaultUnit: 'Capsule',
    defaultInstruction: 'পেট ব্যথার সময় খাবার পর',
    defaultDuration: '৩ দিন'
  },
  {
    id: 'med-67',
    brandName: 'Norvis',
    genericName: 'Tiemonium Methylsulphate',
    type: 'Tab',
    strength: '50 mg',
    category: 'Antispasmodic',
    defaultDosage: '1+1+1',
    defaultUnit: 'Tablet',
    defaultInstruction: 'পেটে তীব্র ব্যথা হলে খাবার পর',
    defaultDuration: '৩ দিন'
  },

  // Laxatives & Constipation
  {
    id: 'med-68',
    brandName: 'Avolac',
    genericName: 'Lactulose',
    type: 'Syp',
    strength: '3.35 gm / 5 ml',
    category: 'Laxative',
    defaultDosage: '0+0+1',
    defaultUnit: '১/২ কাপ পানিতে ৩ চামচ (15 ml)',
    defaultInstruction: 'রাতে আধা কাপ কুসুম গরম পানিতে মিশিয়ে খাবেন',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-69',
    brandName: 'Isabgol Husk',
    genericName: 'Psyllium Husk (ইসবগুল)',
    type: 'Sachet',
    strength: 'Natural Fiber',
    category: 'Laxative',
    defaultDosage: '0+0+1',
    defaultUnit: '১ কাপ পানিতে ২ চামচ',
    defaultInstruction: 'রাতে ১ কাপ পানিতে ভিজিয়ে সাথে সাথে খাবেন',
    defaultDuration: 'চলবে'
  },

  // Eye & Ear Drops
  {
    id: 'med-70',
    brandName: 'Optichlor',
    genericName: 'Chloramphenicol',
    type: 'Drop',
    strength: '0.5%',
    category: 'Ophthalmic',
    defaultDosage: '1+1+1+1',
    defaultUnit: '১ ফোঁটা করে (1 Drop)',
    defaultInstruction: 'আক্রান্ত চোখে ১ ফোঁটা করে দিনে ৪ বার',
    defaultDuration: '৭ দিন'
  },
  {
    id: 'med-71',
    brandName: 'Otobiotic',
    genericName: 'Polymyxin + Neomycin + Hydrocortisone',
    type: 'Drop',
    strength: 'Ear Drops',
    category: 'ENT',
    defaultDosage: '2+2+2',
    defaultUnit: '২ ফোঁটা (2 Drops)',
    defaultInstruction: 'আক্রান্ত কানে দিনে ৩ বার',
    defaultDuration: '৫ দিন'
  },

  // Anti-fungal / Dermatology
  {
    id: 'med-72',
    brandName: 'Fungidal',
    genericName: 'Fluconazole',
    type: 'Cap',
    strength: '150 mg',
    category: 'Antifungal',
    defaultDosage: 'সপ্তাহে ১টি',
    defaultUnit: 'Capsule',
    defaultInstruction: 'প্রতি সপ্তাহে নির্দিষ্ট দিনে ১টি',
    defaultDuration: '৪ সপ্তাহ'
  },
  {
    id: 'med-73',
    brandName: 'Pevisone Cream',
    genericName: 'Econazole + Triamcinolone',
    type: 'Ointment',
    strength: 'Cream 10g',
    category: 'Dermatology',
    defaultDosage: '1+0+1',
    defaultUnit: 'পরিমাণমতো',
    defaultInstruction: 'আক্রান্ত ত্বকে পরিষ্কার করে সকালে ও রাতে লাগাবেন',
    defaultDuration: '১৪ দিন'
  }
];

// Presets for quick dosage fraction builder
export const FRACTION_PRESETS = [
  { label: '1/4', display: '¼', num: 1, den: 4, title: 'Quarter (১/৪ এক-চতুর্থাংশ)' },
  { label: '1/2', display: '½', num: 1, den: 2, title: 'Half (১/২ আধা)' },
  { label: '3/4', display: '¾', num: 3, den: 4, title: 'Three-Quarters (৩/৪ পৌনে)' },
  { label: '1', display: '1', num: 1, den: 1, title: 'Full (১ টি)' },
  { label: '1 1/2', display: '1½', num: 3, den: 2, whole: 1, title: 'One and Half (১ ১/২ দেড়)' },
  { label: '2', display: '2', num: 2, den: 1, title: 'Two (২ টি)' },
  { label: '2 1/2', display: '2½', num: 5, den: 2, whole: 2, title: 'Two and Half (২ ১/২ আড়াই)' },
  { label: '3', display: '3', num: 3, den: 1, title: 'Three (৩ টি)' },
];

// Common clinical timing frequencies
export const FREQUENCY_PRESETS = [
  { code: '1+0+1', label: '1+0+1 (সকাল ও রাত)', bn: 'সকালে ১টি ও রাতে ১টি' },
  { code: '1+1+1', label: '1+1+1 (সকাল, দুপুর ও রাত)', bn: 'সকাল, দুপুর ও রাতে ১টি' },
  { code: '0+0+1', label: '0+0+1 (শুধু রাতে)', bn: 'প্রতিদিন রাতে ১টি' },
  { code: '1+0+0', label: '1+0+0 (শুধু সকালে)', bn: 'প্রতিদিন সকালে ১টি' },
  { code: '1/2+0+1/2', label: '½+0+½ (আধা + ০ + আধা)', bn: 'সকালে আধা ও রাতে আধা' },
  { code: '1+0+1/2', label: '1+0+½ (সকালে ১, রাতে আধা)', bn: 'সকালে ১টি ও রাতে আধা' },
  { code: '1/2+1/2+1/2', label: '½+½+½ (তিন বেলা আধা)', bn: 'তিন বেলা আধা করে' },
  { code: '1+1+1+1', label: '1+1+1+1 (চার বেলা)', bn: 'দিনে ৪ বার (৬ ঘন্টা পর পর)' },
  { code: '0+1+0', label: '0+1+0 (শুধু দুপুরে)', bn: 'প্রতিদিন দুপুরে ১টি' },
  { code: 'SOS', label: 'প্রয়োজনে (SOS)', bn: 'তীব্র ব্যথা বা অসুখ বাড়লে' },
];

// Common units with special Half Cup emphasis as requested by user
export const UNIT_PRESETS = [
  { id: 'tab', label: 'Tablet (ট্যাবলেট)', short: 'Tab' },
  { id: 'cap', label: 'Capsule (ক্যাপসুল)', short: 'Cap' },
  { id: 'half_cup', label: '১/২ কাপ (Half Cup)', short: '১/২ কাপ', isFraction: true },
  { id: 'one_cup', label: '১ কাপ (1 Cup)', short: '১ কাপ' },
  { id: 'tsp', label: '১ চামচ (Teaspoon)', short: '১ চামচ' },
  { id: 'two_tsp', label: '২ চামচ (2 Teaspoon)', short: '২ চামচ' },
  { id: 'half_tsp', label: '১/২ চামচ (Half Teaspoon)', short: '১/২ চামচ', isFraction: true },
  { id: 'ml', label: 'ml (মিলি)', short: 'ml' },
  { id: 'drop', label: 'ফোঁটা (Drops)', short: 'ড্রপ' },
  { id: 'puff', label: 'চাপ (Puff)', short: 'চাপ' },
  { id: 'sachet', label: 'স্যাশে (Sachet)', short: 'স্যাশে' },
];

// Instructions presets
export const INSTRUCTION_PRESETS = [
  'খাবার পরে (After meal)',
  'খাবার পূর্বে (Before meal)',
  'ভরা পেটে (With meal)',
  'খালি পেটে (Empty stomach)',
  'ঘুমানোর আগে (At bedtime)',
  '১/২ কাপ পানিতে মিশিয়ে',
  'পায়খানার রাস্তায় ব্যবহার করবেন (মলাশয়ে / Suppository)',
  'শিরায় দিবেন (IV)',
  'মাংসে বা শিরায় পুশ করবেন (IM / IV)',
  'মাংসপেশিতে পুশ করবেন (IM / Deep IM)',
  'রক্তের শিরায় আস্তে আস্তে দিবেন (Slow IV)',
  'চামড়ার নিচে পুশ করবেন (SC / Subcutaneous)',
  'জ্বর ১০১°F এর বেশি হলে পায়খানার রাস্তায় দিবেন',
  'ব্যথা বাড়লে পায়খানার রাস্তায় দিবেন',
  'কুসুম গরম পানিতে মিশিয়ে',
  'চুষে খাবেন (Chewable)',
  'ব্যথা বা জ্বর থাকলে',
  'প্রয়োজনে (When required)',
];

// Duration presets
export const DURATION_PRESETS = [
  '৩ দিন',
  '৫ দিন',
  '৭ দিন',
  '১০ দিন',
  '১৪ দিন',
  '১ মাস',
  '২ মাস',
  '৩ মাস',
  'চলবে (Continue)',
  'জ্বর থাকা পর্যন্ত',
];
