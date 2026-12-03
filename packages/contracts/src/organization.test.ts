import { describe, expect, it } from 'vitest';
import {
  OrganizationResponse,
  UpdateOrganizationRequest,
} from './organization.js';

describe('organization legal link contracts', () => {
  it('accepts configured legal links and explicit removal', () => {
    const patch = {
      imprintUrl: 'https://club.example.test/imprint',
      privacyUrl: null,
    };
    expect(UpdateOrganizationRequest.parse(patch)).toEqual(patch);
    expect(
      UpdateOrganizationRequest.safeParse({ privacyUrl: 'not a URL' }).success,
    ).toBe(false);
  });

  it('returns null legal links for legacy organizations without inventing URLs', () => {
    const response = OrganizationResponse.parse({
      id: '00000000-0000-4000-8000-000000000001',
      slug: 'club',
      name: 'Club',
      status: 'active',
      contactEmail: null,
      websiteUrl: 'https://club.example.test',
      timezone: 'UTC',
      locale: 'de',
      currency: 'EUR',
    });
    expect(response.imprintUrl).toBeNull();
    expect(response.privacyUrl).toBeNull();
  });
});
