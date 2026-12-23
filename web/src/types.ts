// Shapes of the JSON the Flask API sends.

export type Role = "seeker" | "company" | "admin";
export type Me = { id: number; role: Role; email: string; name: string | null };
export type Opt = [string, string];
export type Options = Record<
  "qualification" | "degree" | "college_type" | "experience_level" | "sector" | "mode" | "caste_category" | "rural_urban" | "yes_no" | "income_bracket",
  Opt[]
>;

export type Status = "pending" | "allocated" | "interview_scheduled" | "verified" | "successful" | "accepted" | "rejected";
export type Badge = { status: Status; label: string; tone: string };

export type Profile = {
  user_id: number; name: string; phone: string; age: number; marks10: number; marks12: number; gpa: number;
  qualification: string; degree: string; branch: string; college_name: string; college_type: string; skills: string;
  experience_level: string; sector_interest: string; preferred_mode: string; preferred_location: string;
  caste_category: string; rural_urban: string; aspirational_district: string; lor_available: string;
  first_time_intern: string; pwd: string; income_bracket: string; employed_fulltime: string; student_fulltime: string;
  distance_online_student: string; email?: string;
};

export type Internship = {
  id: number; company_user_id: number; company_name: string; role_title: string; sector: string; required_skills: string;
  seats: number; stipend: string; mode: string; location: string; min_gpa: number; status: string;
};

export type Recommendation = Internship & {
  score: number; reasons: string[]; breakdown: Record<string, string>; matched_skills: string[]; applied: boolean;
};

export type StudentApplication = {
  id: number; status: Status; badge: Badge; match_score: number; internship_id: number; interview_status: string;
  interview_date: string | null; company_verification: string; company_feedback: string | null; created_at: string | null;
  updated_at: string | null; verified_at: string | null; offer_sent_at: string | null; student_preference_rank: number;
  admin_decision_note: string | null; role_title: string; company_name: string; location: string; mode: string;
  sector: string; stipend: string;
};

export type StudentDashboard = {
  profile: Profile | null;
  eligibility: { eligible: boolean; notes: string[] };
  recommendations: Recommendation[];
  applications: StudentApplication[];
  accepted_application_id: number | null;
};

export type CompanyInternshipCard = Internship & {
  status_counts: Partial<Record<Status, number>>; app_count: number; live_count: number; needs_action: number;
};
export type CompanyDashboard = {
  company_name: string;
  totals: { posted: number; waiting_admin: number; allocated: number; interview: number; verified: number; offers: number; accepted: number };
  internships: CompanyInternshipCard[];
};
export type CompanyCandidate = {
  id: number; seeker_user_id: number; status: Status; badge: Badge; match_score: number; interview_status: string;
  interview_date: string | null; company_verification: string; company_feedback: string | null; updated_at: string | null;
  verified_at: string | null; offer_sent_at: string | null; admin_decision_note: string | null;
  name: string; age: number; phone: string; skills: string; gpa: number; degree: string; branch: string; college_name: string;
  experience_level: string; sector_interest: string; preferred_mode: string; preferred_location: string; email: string;
};
export type CompanyInternship = { internship: Internship; candidates: CompanyCandidate[]; pending_with_admin: number };

export type AdminInternshipRow = Internship & {
  app_count: number; pending_count: number; allocated_count: number; interview_count: number; verified_count: number;
  offer_count: number; accepted_count: number;
};
export type AdminDashboard = {
  internships: AdminInternshipRow[];
  stats: Record<Status, number>;
  inclusion: { live_total: number; rural: number; aspirational: number; social: number; first_time: number };
  people: { students: number; profiles: number; companies: number; open_internships: number; open_seats: number; reapproval: number };
  research: {
    summary: Record<string, string>;
    model_comparison: Record<string, string>[];
    feature_importance: Record<string, string>[];
    charts: string[];
  };
};
export type RankedCandidate = {
  application_id: number; user_id: number; name: string; phone: string; skills: string; score: number;
  skill_similarity: number; semantic_similarity: number; success_probability: number; offer_acceptance_probability: number;
  opportunity_gap_score: number; policy_priority_score: number; ai_rank_score: number; student_preference_rank: number;
  reasons: string[]; breakdown: Record<string, string>; eligibility_notes: string[];
  other_live: { role_title: string; company_name: string; badge: Badge }[];
};
export type AdminInternship = {
  internship: Internship;
  ranked: RankedCandidate[];
  ineligible: { seeker_user_id: number; name: string; notes: string[] }[];
  pipeline: { seeker_user_id: number; status: Status; badge: Badge; match_score: number; updated_at: string; allocation_batch: string | null;
    admin_decision_note: string | null; company_feedback: string | null; name: string; skills: string }[];
  total_applications: number;
  live_pipeline_count: number;
};
export type AdminSeeker = {
  profile: Profile;
  eligibility: { eligible: boolean; notes: string[] };
  applications: { internship_id: number; status: Status; badge: Badge; match_score: number; student_preference_rank: number;
    interview_date: string | null; company_feedback: string | null; admin_decision_note: string | null; offer_sent_at: string | null;
    role_title: string; company_name: string; current: boolean }[];
};
