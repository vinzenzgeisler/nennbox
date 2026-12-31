import { teamRoles, type Team } from '@nennbox/contracts';
import { AppChip, AppStatusPill, Menu, MenuItem } from '@nennbox/ui';
import { TeamScopePills } from './TeamScopePills.js';
import { teamDate } from './teamApi.js';

/** One open invitation: recipient, inviter, role, access scope and its actions. */
export function TeamInvitationRow({
  row,
  actor,
  busy,
  onResend,
  onRevoke,
}: {
  row: Team['invitations'][number];
  actor: Team['history'][number] | undefined;
  busy: boolean;
  onResend: () => void;
  onRevoke: () => void;
}) {
  return (
    <li className="nb-team-row">
      <div className="nb-team-person">
        <strong>{row.email}</strong>
        <span>
          Eingeladen von{' '}
          {actor?.actorName || actor?.actorSubject || 'Unbekannt'}
        </span>
      </div>
      <div className="nb-team-meta">
        <AppChip>{teamRoles[row.role].label}</AppChip>
        <TeamScopePills scopeKind={row.scopeKind} events={row.events} />
        <AppStatusPill status="vor">Eingeladen</AppStatusPill>
        <small>Gültig bis {teamDate(row.expiresAt)}</small>
      </div>
      <Menu label={`Aktionen für ${row.email}`}>
        <MenuItem disabled={busy} onClick={onResend}>
          Erneut senden
        </MenuItem>
        <MenuItem tone="danger" disabled={busy} onClick={onRevoke}>
          Widerrufen
        </MenuItem>
      </Menu>
    </li>
  );
}
