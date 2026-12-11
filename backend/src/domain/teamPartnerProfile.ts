export interface TeamPartnerProfileDocuments {
  profilePhoto?: unknown
  aadhaarPdf?: unknown
  aadhaarFront?: unknown
  aadhaarBack?: unknown
  aadhaarNumberEncrypted?: unknown
  name?: unknown
  email?: unknown
  phone?: unknown
  state?: unknown
  district?: unknown
}

export function getTeamPartnerAadhaarMode(
  profile: TeamPartnerProfileDocuments,
): 'pdf' | 'front_back' | null {
  if (profile.aadhaarPdf) return 'pdf'
  if (profile.aadhaarFront && profile.aadhaarBack) return 'front_back'
  return null
}

export function isTeamPartnerProfileComplete(profile: TeamPartnerProfileDocuments): boolean {
  return Boolean(
    profile.name
      && profile.email
      && profile.phone
      && profile.state
      && profile.district
      && profile.aadhaarNumberEncrypted
      && profile.profilePhoto
      && getTeamPartnerAadhaarMode(profile),
  )
}
