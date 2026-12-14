// The registration choice is a form preference. Only the server determines the workspace.
export type RegistrationKind = "marketer" | "supervisor";
export function supervisorWorkspace(nativeSupervisor: boolean, sharedWeb: boolean, role?: string) {
  return nativeSupervisor || (sharedWeb && role === "supervisor");
}
export function sellerStorage(owner: string, webSupervisor: boolean) {
  return webSupervisor ? "supervisor." + owner : owner;
}
