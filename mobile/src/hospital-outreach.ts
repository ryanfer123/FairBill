type Contact = { value: string; desk: string; source: string };
type HospitalContact = { email?: Contact; phone?: Contact };

const telangana = 'https://www.telangana.gov.in/Contacts/Hospitals/';
const bengaluru = 'https://bengaluruurban.nic.in/en/public-utility-category/hospitals/';
const delhi = 'https://health.delhi.gov.in/health/delhi-government-hospitals';
const chennaiDirectory = 'https://www.agritech.tnau.ac.in/pdf/Telephone%20Directory%20-%202025_250802_095754.pdf#page=589';
const madrasCharter = 'https://mmc.tn.gov.in/en/aboutus/citizen-charter/';

export const hospitalOutreach: Readonly<Partial<Record<string, HospitalContact>>> = {
  nims: { phone: { value: '+914023489999', desk: 'Hospital enquiries', source: telangana } },
  osmania: { phone: { value: '+914023538846', desk: 'Hospital enquiries', source: telangana } },
  gandhi: {
    email: { value: 'supdt_gandhihospital@yahoo.co.in', desk: 'General hospital contact', source: 'https://gandhihospital.telangana.gov.in/contact.htm' },
    phone: { value: '+914027505566', desk: 'Hospital enquiries', source: 'https://gandhihospital.telangana.gov.in/contact.htm' },
  },
  mnj: { phone: { value: '+914023397000', desk: 'Hospital enquiries', source: telangana } },
  niloufer: { phone: { value: '+914023314095', desk: 'Hospital enquiries', source: telangana } },
  kidwai: { phone: { value: '+918026094000', desk: 'Hospital enquiries', source: bengaluru } },
  bowring: { phone: { value: '+918025591362', desk: 'Hospital enquiries', source: bengaluru } },
  jayadeva: {
    email: { value: 'director.sjicr@gmail.com', desk: 'Director’s office', source: 'https://jayadevacardiology.com/contact_us.html' },
    phone: { value: '+918022972267', desk: 'Public relations help desk', source: 'https://jayadevacardiology.com/contact_us.html' },
  },
  'esi-rajajinagar': {
    email: { value: 'esipgi.rajblr@gmail.com', desk: 'General hospital contact', source: 'https://esic.gov.in/attachments/newseventfile/Fortnight_Activities_carried_out_on_05_March_in_connection_with_ESIC_75th_foundation_day_reg_1773117413.pdf#page=1' },
    phone: { value: '+918023324112', desk: 'Hospital enquiries', source: bengaluru },
  },
  'tata-parel': {
    email: { value: 'feedback@tmc.gov.in', desk: 'Patient feedback and grievances', source: 'https://tmc.gov.in/assets/PDF/TMH_Patient_Booklet_2026_Low%20Res.pdf#page=98' },
    phone: { value: '+912224177000', desk: 'Hospital switchboard', source: 'https://tmc.gov.in/event/upload/12112025_5/TMH_Brochure_%20patient%20booklet.pdf#page=47' },
  },
  kem: {
    email: { value: 'kemwebsite@kem.edu', desk: 'General hospital information', source: 'https://www.kem.edu/contact-us' },
    phone: { value: '+912224107000', desk: 'Hospital enquiries', source: 'https://www.kem.edu/contact-us' },
  },
  jj: {
    email: { value: 'rmosjjh@gmail.com', desk: 'Patient enquiries', source: 'https://gmcjjh.edu.in/contact-us/' },
    phone: { value: '+912223735555', desk: 'Patient enquiries', source: 'https://gmcjjh.edu.in/contact-us/' },
  },
  gt: {
    email: { value: 'info@gthospital.in', desk: 'General hospital contact', source: 'https://mumbaicity.gov.in/en/public-utility/g-t-hospital/' },
    phone: { value: '+912222621465', desk: 'Hospital enquiries', source: 'https://mumbaicity.gov.in/en/public-utility/g-t-hospital/' },
  },
  'st-george': { phone: { value: '+912222620242', desk: 'Hospital enquiries', source: 'https://www.stgh.in/contacts/' } },
  actrec: {
    email: { value: 'feedback@actrec.gov.in', desk: 'Patient enquiries', source: 'https://actrec.gov.in/contact-us-0' },
    phone: { value: '+912268735000', desk: 'Hospital enquiries', source: 'https://actrec.gov.in/contact-us-0' },
  },
  rgggh: {
    email: { value: 'gghdean@gmail.com', desk: 'Dean’s office', source: chennaiDirectory },
    phone: { value: '+914425305112', desk: 'Hospital enquiries', source: madrasCharter },
  },
  stanley: { email: { value: 'medsupdtkmch@yahoo.in', desk: 'Hospital administration', source: chennaiDirectory } },
  kilpauk: { phone: { value: '+914428364951', desk: 'Hospital enquiries', source: 'https://chennai.nic.in/public-utility/government-kilpauk-hospital/' } },
  omandurar: { phone: { value: '+914425666000', desk: 'Hospital enquiries', source: 'https://chennai.nic.in/public-utility/govt-multi-super-speciality-hospital/' } },
  kasturba: { phone: { value: '+914428544901', desk: 'Hospital enquiries', source: madrasCharter } },
  'aiims-rpc': { phone: { value: '+911126593012', desk: 'R.P. Centre reception and enquiries', source: 'https://aiims.edu/index.php/en/contact_us_rpc' } },
  safdarjung: {
    email: { value: 'grcell@vmmc-sjh.nic.in', desk: 'Patient grievance cell', source: 'https://vmmc-sjh.mohfw.gov.in/public-grievance-mechanism-safdarjung-hospital' },
    phone: { value: '+911126707150', desk: 'Patient grievance cell', source: 'https://vmmc-sjh.mohfw.gov.in/public-grievance-mechanism-safdarjung-hospital' },
  },
  ssk: {
    email: { value: 'directorlhmc@gmail.com', desk: 'Director’s office', source: 'https://health.delhi.gov.in/sites/default/files/inline-files/pmp.pdf#page=1' },
  },
  'lok-nayak': {
    email: { value: 'lnhmsoffice@gmail.com', desk: 'Hospital administration', source: delhi },
    phone: { value: '+911123236000', desk: 'Hospital enquiries', source: delhi },
  },
  ddu: {
    email: { value: 'msdduh@yahoo.in', desk: 'Hospital administration', source: delhi },
    phone: { value: '+911125494402', desk: 'Hospital enquiries', source: delhi },
  },
};
