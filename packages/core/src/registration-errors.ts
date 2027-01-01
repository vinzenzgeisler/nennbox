export type RegistrationUnavailableReason =
  | 'event-unavailable'
  | 'registration-closed'
  | 'language-not-offered'
  | 'submission-in-progress'
  | 'custom-field-unknown'
  | 'multiple-entries-disabled'
  | 'requested-start-number-hidden'
  | 'organization-unavailable'
  | 'terms-mismatch'
  | 'terms-required'
  | 'health-consent-required'
  | 'prior-group'
  | 'class-price-missing'
  | 'upload-missing'
  | 'required-answer'
  | 'invalid-answer'
  | 'invalid-participant'
  | 'age-restricted'
  | 'guardian-required'
  | 'too-many-classes'
  | 'class-unavailable'
  | 'capacity-exceeded'
  | 'waitlist-unavailable'
  | 'shared-email-disallowed'
  | 'draft-field-unknown'
  | 'draft-upload-invalid'
  | 'passenger-unavailable'
  | 'passenger-required'
  | 'spare-vehicle-unavailable'
  | 'origin-unavailable';

export class RegistrationUnavailable extends Error {
  constructor(readonly reason: RegistrationUnavailableReason) {
    super('Registration unavailable');
    this.name = 'RegistrationUnavailable';
  }
}
