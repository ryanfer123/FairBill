import { cityInfo, type City } from './india-cities';

type Reference = { title: string; url: string };
type Scheme = { title: string; detail: string; next: string; source: Reference; secondarySource?: Reference; priority: boolean };

export type Hospital = { id: string; name: string; source: Reference; next: string; policyId?: string; categoryReview?: boolean };

const directorySources = {
  hyderabad: { title: 'Telangana government hospital directory', url: 'https://www.telangana.gov.in/Contacts/hospitals/' },
  bengaluru: { title: 'Bengaluru Urban district hospital directory', url: 'https://bengaluruurban.nic.in/en/public-utility-category/hospitals/' },
  mumbai: { title: 'Mumbai City district hospital directory', url: 'https://mumbaicity.gov.in/en/public-utility-category/hospitals/' },
  chennai: { title: 'Tamil Nadu government teaching hospitals', url: 'https://www.tnhealth.org/tngovin/dme/dme.php' },
  'new-delhi': { title: 'Delhi Health Department hospital listing', url: 'https://health.delhi.gov.in/sites/default/files/inline-files/pmp.pdf' },
} satisfies Record<City, Reference>;

function listed(city: City, id: string, name: string, source = directorySources[city]): Hospital {
  return { id, name, source, next: 'Contact admissions and ask which office verifies scheme participation and cashless approval for the exact treatment.' };
}

export const hospitalDirectory: Record<City, Hospital[]> = {
  hyderabad: [{
    id: 'nims',
    name: 'Nizam’s Institute of Medical Sciences',
    source: { title: 'Ministry of Health hospital listing', url: 'https://rarediseases.mohfw.gov.in/Home/NIMS' },
    next: 'Ask NIMS admissions where to check Aarogyasri registration, the procedure package, and any amount payable outside it.',
  }, listed('hyderabad', 'osmania', 'Osmania General Hospital'),
    listed('hyderabad', 'gandhi', 'Gandhi Hospital, Secunderabad'),
    listed('hyderabad', 'mnj', 'MNJ Cancer Hospital, Red Hills'),
    listed('hyderabad', 'niloufer', 'Niloufer Hospital, Red Hills')],
  bengaluru: [{
    id: 'kidwai',
    name: 'Kidwai Memorial Institute of Oncology',
    source: { title: 'Government of India institute listing', url: 'https://www.indiascienceandtechnology.gov.in/allstinstitutions/kidwai-memorial-institute-oncology-0?language=en' },
    next: 'Ask Kidwai’s admissions desk which public scheme can cover the planned cancer treatment and whether you need a referral.',
  }, {
    id: 'nimhans', policyId: 'nimhans-bengaluru', name: 'NIMHANS, Bengaluru',
    source: { title: 'NIMHANS patient welfare schemes', url: 'https://www.nimhans.ac.in/welfare-schemes' },
    next: 'Ask Patient Welfare about hospital levy exemptions and which documents they need to assess this case.',
  }, listed('bengaluru', 'bowring', 'Bowring and Lady Curzon Hospital'),
    listed('bengaluru', 'jayadeva', 'Jayadeva Institute of Cardiology'),
    listed('bengaluru', 'kc-general', 'K.C. General Hospital'),
    listed('bengaluru', 'esi-rajajinagar', 'ESI Hospital, Rajajinagar')],
  mumbai: [{
    id: 'tata-parel',
    categoryReview: true,
    name: 'Tata Memorial Hospital, Parel',
    source: { title: 'Tata Memorial patient booklet, financial support', url: 'https://tmc.gov.in/event/upload/12112025_5/TMH_Brochure_%20patient%20booklet.pdf' },
    next: 'Ask Medical Social Services in the Golden Jubilee Block about applicable government packages and a needs assessment if there is still a gap.',
  }, listed('mumbai', 'kem', 'KEM Hospital, Parel'),
    listed('mumbai', 'jj', 'Sir J.J. Hospital'),
    listed('mumbai', 'gt', 'Gokuldas Tejpal Hospital'),
    listed('mumbai', 'st-george', 'St George Hospital'),
    {
      id: 'actrec', policyId: 'actrec-navi-mumbai', name: 'ACTREC, Navi Mumbai',
      source: { title: 'ACTREC outpatient procedure', url: 'https://actrec.gov.in/out-patient-procedure' },
      next: 'Ask the ACTREC Front Office about speaking with a Medical Social Worker for a patient category assessment.',
    }],
  chennai: [{
    id: 'rgggh', policyId: 'rgggh-chennai',
    name: 'Rajiv Gandhi Government General Hospital',
    source: { title: 'Madras Medical College insurance page', url: 'https://mmc.tn.gov.in/en/teaching-hospitals/rgggh/insurance/' },
    next: 'Ask the hospital’s CMCHIS desk for the current enrolment rules and whether the planned treatment is a listed package.',
  }, listed('chennai', 'stanley', 'Government Stanley Medical College Hospital'),
    listed('chennai', 'kilpauk', 'Government Kilpauk Medical College Hospital'),
    listed('chennai', 'omandurar', 'Tamil Nadu Government Multi Super Speciality Hospital, Omandurar'),
    listed('chennai', 'kasturba', 'Government Kasturba Gandhi Hospital for Women and Children', {
      title: 'Tamil Nadu Health Department teaching hospital listing', url: 'https://www.tnhealth.org/directorate/memmc.htm',
    })],
  'new-delhi': [{
    id: 'aiims-rpc',
    policyId: 'aiims-delhi-rpc',
    name: 'AIIMS New Delhi, R.P. Centre',
    source: { title: 'AIIMS Patient Welfare Services', url: 'https://aiims.edu/index.php/en/2023-07-19-08-55-03' },
    next: 'Ask the R.P. Centre Medical Social Welfare Unit about its assessment for charge exemptions and which documents to bring.',
  }, listed('new-delhi', 'safdarjung', 'Safdarjung Hospital'),
    listed('new-delhi', 'ssk', 'Lady Hardinge Medical College and Smt. Sucheta Kriplani Hospital'),
    listed('new-delhi', 'lok-nayak', 'Lok Nayak Hospital', {
      title: 'Lok Nayak Hospital information and help desk', url: 'https://lnjp.delhi.gov.in/lnjp/contact-us-13',
    }),
    listed('new-delhi', 'ddu', 'Deen Dayal Upadhyay Hospital')],
};

export const officialEligibility = 'https://beneficiary.nha.gov.in/';
export const officialBeneficiaryRights = 'https://nha.gov.in/img/resources/Adhikar-Patra.pdf';
export const officialHospitalSearch = 'https://hem.nha.gov.in/search';

export const stateSchemes: Record<City, Omit<Scheme, 'priority'>> = {
  hyderabad: {
    title: 'Rajiv Aarogyasri',
    detail: 'Telangana verifies the household’s beneficiary record. Coverage depends on a listed procedure and a participating hospital.',
    next: 'Bring the household’s scheme or food security documents to the Aarogyamithra desk and ask them to check the live record.',
    source: { title: 'Telangana Aarogyasri scheme', url: 'https://rajivaarogyasri.telangana.gov.in/ASRI2.0/portal/aarogyasri-scheme.html' },
  },
  bengaluru: {
    title: 'Ayushman Bharat–Arogya Karnataka',
    detail: 'Karnataka’s scheme has different entitlements. Residence or a card alone does not confirm which package the patient can use.',
    next: 'Ask a designated enrolment desk which category applies and whether a referral is required.',
    source: { title: 'Bengaluru Urban government scheme guide', url: 'https://bengaluruurban.nic.in/en/healthdept/ayushman-bharth-arogya-karnataka/' },
  },
  mumbai: {
    title: 'MJPJAY and PM-JAY',
    detail: 'Maharashtra’s integrated scheme lists several categories, including some families who use domicile proof in place of a ration card.',
    next: 'Ask the scheme desk to verify the applicable category and the covered procedure using your ration card or Maharashtra domicile documents.',
    source: { title: 'Maharashtra hospital administration manual', url: 'https://healthmocp.maharashtra.gov.in/Hospital%20Manual%20Volume%20II%2009012025.pdf' },
  },
  chennai: {
    title: 'CMCHIS',
    detail: 'Tamil Nadu uses household documents and an income check. Published government pages show different income limits.',
    next: 'Use the official family eligibility check or call the CMCHIS desk to confirm the current limit. Have the family card and income certificate available.',
    source: { title: 'Tamil Nadu CMCHIS eligibility check', url: 'https://cmchistn.com/enrollment/eligibility-check' },
    secondarySource: { title: 'Tamil Nadu scheme guidelines', url: 'https://www.cmchistn.com/Tender%20document%202022.pdf' },
  },
  'new-delhi': {
    title: 'Delhi Arogya Kosh',
    detail: 'The government-hospital assistance route lists Delhi residence for the last three years, annual family income up to ₹3 lakh, and treatment in a qualifying government hospital. Separate referral routes have different rules.',
    next: 'Ask the government hospital’s Medical Superintendent’s office which route applies and request a certified treatment estimate.',
    source: { title: 'Delhi Directorate General of Health Services', url: 'https://dgehs.delhi.gov.in/dghs/delhi-arogya-kosh' },
  },
};

export type Answer = 'yes' | 'no' | 'unsure';
export type Question = 'senior' | 'ayushman' | 'resident' | 'esi' | 'delhiResidence' | 'delhiIncome' | 'govHospital';
export type Answers = Partial<Record<Question, Answer>>;

export function coverageQuestions(city: City): { id: Question; label: string }[] {
  return [
    { id: 'senior', label: 'Is the patient aged 70 or older?' },
    { id: 'ayushman', label: 'Is the patient on the Ayushman beneficiary list or do they have an Ayushman card?' },
    { id: 'resident', label: `Does the patient live in or hold public health cover from ${cityInfo(city).state}?` },
    ...(city === 'new-delhi' ? [
      { id: 'delhiResidence', label: 'Has the patient lived in Delhi for at least three years?' },
      { id: 'delhiIncome', label: 'Is the annual family income ₹3 lakh or less?' },
      { id: 'govHospital', label: 'Is the treatment at a government hospital in Delhi?' },
    ] as const : []),
    { id: 'esi', label: 'Is the patient an ESI-insured worker or a registered family member?' },
  ];
}

export function coverageRoutes(city: City, answers: Answers): Scheme[] {
  const state = stateSchemes[city];
  const delhiMatches = answers.resident !== 'no' && answers.delhiResidence === 'yes' && answers.delhiIncome === 'yes' && answers.govHospital === 'yes';
  const senior = answers.senior === 'yes';
  return [
    ...(senior ? [{
      title: 'Ayushman Vay Vandana for ages 70+',
      detail: 'NHA lists age 70 or older as the criterion for this route, regardless of income. The scheme desk still checks enrolment and package coverage.',
      next: 'Check enrolment with the official portal or an Ayushman desk. Ask how any existing government cover affects the choice.',
      source: { title: 'National Health Authority senior citizen FAQs', url: 'https://nha.gov.in/img/resources/English_FAQs_related_to_the_benefits_for_senior_citizens.pdf' },
      priority: true,
    }] : []),
    {
      title: 'Ayushman Bharat PM-JAY',
      detail: senior
        ? 'The official beneficiary list and the hospital’s active package determine whether this route applies.'
        : 'Check the official beneficiary list and the hospital package. Patients aged 70 or older can also check Ayushman Vay Vandana.',
      next: 'Confirm the patient’s beneficiary record and ask the hospital to check the exact procedure and cashless approval.',
      source: { title: 'National Health Authority beneficiary portal', url: officialEligibility },
      priority: answers.ayushman === 'yes',
    },
    { ...state, priority: city === 'new-delhi' ? delhiMatches : answers.resident === 'yes' },
    ...(answers.esi === 'yes' || answers.esi === 'unsure' ? [{
      title: 'Employees’ State Insurance',
      detail: 'An ESI-insured worker or registered family member may receive care through the designated ESI facilities and referral process.',
      next: 'Check the ESI record with the designated dispensary and ask whether the chosen hospital needs a referral.',
      source: { title: 'ESIC employee booklet', url: 'https://esic.gov.in/press/ESIC%20Employees%20Booklet%20English.pdf' },
      priority: answers.esi === 'yes',
    }] : []),
  ].sort((left, right) => Number(right.priority) - Number(left.priority));
}
