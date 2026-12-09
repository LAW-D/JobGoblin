const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const daysAgo = (d) => new Date(Date.now() - d * 864e5).toISOString();
const inDays = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);

const LOGO = (n) => (n ? `http://localhost:${process.env.MOCK_PORT || 54321}/logos/${n}.png` : "");

export function seed() {
  const user = { id: id(1), aud: "authenticated", role: "authenticated", email: "maya@example.com", email_confirmed_at: daysAgo(30), created_at: daysAgo(30), user_metadata: { name: "Maya Lopez" }, app_metadata: { provider: "email" }, identities: [{}], factors: [] };
  const U = user.id;
  const resume = { template: "classic", name: "Maya Lopez", headline: "Junior looking for a part-time barista job", email: "maya@example.com", phone: "(512) 555-0142", location: "Austin, TX", links: [], summary: "",
    experience: [
      { title: "Volunteer barista", org: "Lakeside High Coffee Cart", location: "Austin, TX", start: "Sep 2025", end: "Present", bullets: ["Make 60+ drinks each morning before first period", "Trained 4 new volunteers on the espresso machine", "Track milk and cup inventory in a shared spreadsheet"] },
      { title: "Babysitter", org: "Neighborhood families", location: "Austin, TX", start: "Jun 2024", end: "Present", bullets: ["Care for three children ages 4 to 9 on weekends", "Plan games and help with homework"] },
    ],
    education: [{ school: "Lakeside High School", degree: "High School Diploma, expected May 2028", location: "Austin, TX", start: "", end: "", details: ["GPA 3.7", "Spanish Club treasurer"] }],
    projects: [], skills: ["Customer service", "Espresso drinks", "Bilingual (English and Spanish)", "Google Sheets"], extras: [], order: ["summary", "experience", "education", "projects", "skills", "extras"] };
  const letter = { template: "classic", name: "Maya Lopez", email: "maya@example.com", phone: "(512) 555-0142", location: "Austin, TX", date: "December 8, 2026", recipient: { name: "", title: "", company: "Blue Door Coffee", address: "" },
    greeting: "Dear Hiring Manager,", paragraphs: ["I'd love to join Blue Door Coffee as a part-time barista. Your weekend pour-over class is the reason I started making coffee at home, and I'd be excited to help your customers find their favorite drink.", "At my school's coffee cart I make more than 60 drinks every morning and trained four new volunteers on our espresso machine. Babysitting on weekends has taught me to stay calm and friendly when things get busy.", "I'm available after 3 p.m. on weekdays and all day on weekends. Thank you for your time, and I'd welcome the chance to talk."], closing: "Sincerely," };
  const jobs = [
    { id: id(101), title: "Barista", company: "Blue Door Coffee", location: "Austin, TX", url: "https://example.com/jobs/barista", status: "interview", notes: "", posting: "Part-time barista. Weekends required.", next_date: inDays(3), logo_url: LOGO("blue-door"), company_site: "", created_at: daysAgo(9), updated_at: daysAgo(1) },
    { id: id(102), title: "Summer camp counselor", company: "City Parks & Recreation", location: "Austin, TX", url: "", status: "applied", notes: "", posting: "", next_date: inDays(6), logo_url: LOGO("austin-parks"), company_site: "", created_at: daysAgo(12), updated_at: daysAgo(4) },
    { id: id(103), title: "Grocery cashier", company: "Green Market", location: "Austin, TX", url: "", status: "applied", notes: "", posting: "", next_date: null, created_at: daysAgo(14), updated_at: daysAgo(6) },
    { id: id(104), title: "IT help desk intern", company: "Lakeside Clinic", location: "Remote", url: "", status: "saved", notes: "", posting: "", next_date: inDays(10), logo_url: LOGO("lakeside-clinic"), company_site: "", created_at: daysAgo(2), updated_at: daysAgo(2) },
    { id: id(105), title: "Library page", company: "Austin Public Library", location: "Austin, TX", url: "", status: "saved", notes: "", posting: "", next_date: null, logo_url: LOGO("austin-library"), company_site: "", created_at: daysAgo(1), updated_at: daysAgo(1) },
  ].map((j) => ({ ...j, user_id: U }));
  const documents = [
    { id: id(201), kind: "resume", title: "My resume", content: resume, job_id: null, created_at: daysAgo(20), updated_at: daysAgo(2) },
    { id: id(202), kind: "cover_letter", title: "Cover letter for Blue Door Coffee", content: letter, job_id: id(101), created_at: daysAgo(8), updated_at: daysAgo(8) },
  ].map((d) => ({ ...d, user_id: U }));
  const conversations = [
    { id: id(301), title: "Barista interview practice", summary: "Mock interview for a barista job at Blue Door Coffee, one question at a time.", keywords: ["barista", "interview", "blue door coffee", "customer service"], created_at: daysAgo(1), updated_at: daysAgo(1) },
    { id: id(302), title: "What to wear to an interview", summary: "Outfit advice for a casual retail interview.", keywords: ["outfit", "interview", "retail", "clothes"], created_at: daysAgo(5), updated_at: daysAgo(5) },
    { id: id(303), title: "Summer internship ideas", summary: "Ideas for summer internships in tech and healthcare near Austin.", keywords: ["internship", "summer", "tech", "healthcare", "austin"], created_at: daysAgo(9), updated_at: daysAgo(9) },
    { id: id(304), title: "Asking for a reference", summary: "How to ask a teacher to be a job reference, with a sample message.", keywords: ["reference", "teacher", "email"], created_at: daysAgo(12), updated_at: daysAgo(12) },
  ].map((c) => ({ ...c, user_id: U }));
  const messages = [
    { id: 1, conversation_id: id(301), role: "user", content: "Can you help me get ready for my barista interview at Blue Door Coffee?", created_at: daysAgo(1) },
    { id: 2, conversation_id: id(301), role: "assistant", tier: "iron", content: "Let's do it! I'll ask one question at a time.\n\n**Question 1:** Tell me about a time you helped an upset customer.\n\nTake your time, then type your answer.", created_at: daysAgo(1) },
  ].map((m) => ({ ...m, user_id: U }));
  const listing = (n, title, company, location, type, salary, remote, description, days, logo) => ({ id: id(400 + n), title, company, location, remote, type, salary, description, applyUrl: "https://example.com/apply/" + n, publisher: "Indeed", source: "jsearch", posted: daysAgo(days), logo: LOGO(logo), site: "" });
  const listings = [
    listing(1, "Barista", "Cosmic Coffee", "Austin, TX", "Part-time", "$14 to $17 an hour", false, "Join our team making specialty drinks in a fun, busy café. We'll train you on espresso and pour-over. Weekend shifts required. Must be 16 or older.\n\nWhat you'll do:\n- Greet guests and take orders\n- Make drinks to our recipes\n- Keep the bar clean and stocked", 1, "cosmic-coffee"),
    listing(2, "Teen library assistant", "Austin Public Library", "Austin, TX", "Part-time", "$15 an hour", false, "Shelve books, help visitors find materials and keep the library tidy. Great for students who like quiet, organized work. 10 to 15 hours a week, including some evenings.", 2, "austin-library"),
    listing(3, "Junior web support intern", "Hill Country Health", "Remote", "Internship", "$18 an hour", true, "Help our team update web pages, test forms and fix small bugs. Basic HTML helps; we'll teach the rest. Summer internship, 20 hours a week.", 3, "hill-country-health"),
    listing(4, "Lifeguard", "City of Austin Aquatics", "Austin, TX", "Part-time", "$17 to $19 an hour", false, "Keep swimmers safe at city pools. Certification class provided free. Must be 15 or older and pass a swim test.", 4, "austin-aquatics"),
    listing(5, "Retail sales associate", "Trailhead Outfitters", "Austin, TX", "Part-time", "", false, "Help customers find gear for hiking and camping, run the register and restock shelves. Flexible after-school hours.", 6, "trailhead"),
    listing(6, "Tutor (math and science)", "Bright Path Learning", "Austin, TX", "Part-time", "$20 an hour", false, "Tutor middle school students in math and science after school. Strong grades and patience required.", 8, ""),
    listing(7, "Social media intern", "Lone Star Studio", "Austin, TX", "Internship", "$16 an hour", false, "Plan and film short videos for our Instagram and TikTok, write captions and track what people like. Bring ideas; we'll teach editing.", 5, ""),
    listing(8, "Warehouse associate (weekends)", "Pecan Street Logistics", "Austin, TX", "Part-time", "$18 an hour", false, "Pick and pack orders, scan packages and keep aisles clear. Saturday and Sunday shifts. Must be 18 or older.", 7, ""),
    listing(9, "Office assistant", "Travis County", "Austin, TX", "Part-time", "$16.50 an hour", false, "Answer phones, file records and help visitors at the front counter of a county office. Great first office job.", 9, ""),
  ];
  const FIT = [[88, ["Food", "Part-time", "Entry level"]], [62, ["Part-time", "Entry level"]], [74, ["Tech", "Internship"]], [58, ["Part-time", "No experience needed"]], [55, ["Part-time"]], [67, ["Kids", "Part-time"]], [49, ["Internship"]], [31, ["Part-time"]], [52, ["Part-time", "Entry level"]]];
  listings.forEach((l, i) => Object.assign(l, { fit: FIT[i][0], why: FIT[i][1] }));
  return {
    user, seq: 1000,
    profiles: [{ user_id: U, stage: "high_school", looking_for: ["Part-time job", "Summer job"], interests: ["Food and restaurants", "Tech and computers", "Helping people"], careers: ["Barista", "IT support", "Teacher"], goals: ["Earn money", "Get experience"], skills: resume.skills, todos: [{ id: "t1", text: "Ask Ms. Rivera to be a reference", done: true }, { id: "t2", text: "Practice the \"tell me about yourself\" answer", done: false }], location: "Austin, TX", autopilot: false, onboarded_at: daysAgo(30), updated_at: daysAgo(2) }],
    plans: [{ user_id: U, plan: "plus", trial_plan: null, trial_ends_at: null }],
    memories: [{ user_id: U, notes: "- Junior at Lakeside High School in Austin, TX\n- Wants a part-time barista job, weekends and after 3 p.m.\n- Interested in IT support as a career", updated_at: daysAgo(1) }],
    jobs, documents, conversations, messages,
    document_versions: [{ id: 11, document_id: id(201), user_id: U, note: "Uploaded from resume.pdf", content: resume, created_at: daysAgo(20) }, { id: 12, document_id: id(201), user_id: U, note: "Gobby: Stronger bullets", content: resume, created_at: daysAgo(2) }],
    applications: [{ id: id(501), user_id: U, job_id: id(103), status: "ready", auto: false, resume_doc: id(201), letter_doc: id(202), answers: [{ question: "Why do you want to work at Green Market?", answer: "I shop at Green Market with my family every week and like how friendly the staff are. I'd enjoy helping customers the same way." }], apply_email: "", created_at: daysAgo(3), updated_at: daysAgo(3) }],
    job_swipes: [], listings, ai_usage: [],
  };
}
