export interface AdminConsole {
  getOrganization(): Promise<{ name: string; seatLimit: number }>
}

export interface OrganizationIdentity {
  startSso(organization: string): Promise<{ authorizationUrl: string }>
  provisionMember(member: { id: string; active: boolean }): Promise<void>
}

export interface UsageAnalytics {
  getUsage(period: { from: string; to: string }): Promise<{ activeSeats: number; checks: number }>
}
