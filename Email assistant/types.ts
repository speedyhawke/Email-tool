export interface ToneProfile {
  id: string;
  name: string;
  description: string;
}

export interface Email {
  id: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  body: string;
  timestamp: string;
  read: boolean;
}