export type Platform =
  | "Internshala"
  | "LinkedIn Jobs"
  | "LinkedIn Hidden"
  | "Wellfound"
  | "Foundit"
  | "RemoteOK"
  | "Remotive"
  | "Company Careers";

export type TrackerStatus = "new" | "saved" | "applied" | "emailed" | "interview" | "skipped";

export interface JobCard {
  id: string;
  title: string;
  company: string;
  platform: Platform;
  location: string;
  workMode: "Remote" | "Hybrid" | "Mumbai" | "Part-Time · Remote" | "Part-Time · Mumbai";
  stipend: string;
  duration?: string;
  experienceLevel: string;
  fitScore: number;
  matchReason: string;
  tags: string[];
  applyUrl: string;
  verifiedStatus: "Live" | "Open" | "Past 7d";
  discoveredAt: string;
  postedAt?: string;
  freshnessLabel?: string;
  status: TrackerStatus;
  snippet?: string;
  recruiterEmail?: string;
}

export interface CandidateProfile {
  name: string;
  email: string;
  phone: string;
  portfolio: string;
  location: string;
  college: string;
  degree: string;
  cgpa: string;
  summary: string;
  experience: string;
  projects: {
    name: string;
    stack: string[];
    highlights: string[];
  }[];
  skills: string[];
  resumeFileName?: string;
  resumeUpdatedAt?: string;
  preferences: {
    strictZeroExp: boolean;
    partTimeOnly: boolean;
    hideUnpaidNgo: boolean;
    priorityMumbai: boolean;
    includeHiddenLinkedIn: boolean;
  };
}

export interface ContactLead {
  name: string;
  role: string;
  email?: string;
  linkedinSearchUrl: string;
  isDirectProfile?: boolean;
  sourceUrl?: string;
}

export interface OutreachPack {
  jobId: string;
  contacts: ContactLead[];
  coldEmail: {
    subject: string;
    body: string;
    mailtoUrl: string;
  };
  linkedinDm: string;
  resumeFixes: string[];
  autoFill: {
    fullName: string;
    email: string;
    phone: string;
    college: string;
    degreeAndCgpa: string;
    location: string;
    portfolioUrl: string;
    availability: string;
    whyHireMe: string;
    topProjectPitch: string;
  };
  generatedAt: string;
}
