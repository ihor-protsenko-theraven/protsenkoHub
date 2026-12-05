interface FamilyMember {
  id: string;
  displayName: string;
  email: string;
  role: 'ADMIN' | 'MEMBER';
}

interface FamilyInvitation {
  id: string;
  email: string;
  expiresAt: string;
  createdBy: { displayName: string } | null;
}

/** Стать потрібна лише для норм росту ВООЗ; порожнє — ще не вказано. */
export type ChildSex = 'GIRL' | 'BOY';

interface FamilyChildProfile {
  name: string;
  birthDate: string | null;
  sex: ChildSex | null;
  ageLabel: string | null;
  updatedByName: string | null;
}

export interface FamilyOverview {
  name: string;
  child: FamilyChildProfile | null;
  members: FamilyMember[];
  invitations: FamilyInvitation[];
}

export interface ChildProfileForm {
  name: string;
  birthDate: string;
  sex: ChildSex | '';
}

export interface ChildProfilePayload {
  name: string;
  birthDate: string;
  sex?: ChildSex;
}

export interface InvitationPreview {
  email: string;
  householdName: string;
  expiresAt: string;
}

export interface InviteRegistration {
  displayName: string;
  password: string;
}
