import { useState } from 'react';
import {
  AppActions,
  AppButton,
  AppSection,
  AppSelect,
  AppTextInput,
  AppWorkflowPill,
} from '@nennbox/ui';
import type { Workflow } from './AdminWorkflow.js';

export function WorkflowTrial({ workflow }: { workflow: Workflow }) {
  const initial =
    workflow.statuses.find((s) => (s.id ?? s.key) === 'pending') ??
    workflow.statuses[0];
  const [history, setHistory] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [role, setRole] = useState('admin');
  const current = history.at(-1) ?? initial?.id ?? initial?.key ?? '';
  const selected = workflow.statuses.find((s) => (s.id ?? s.key) === current);
  const edges = workflow.transitions.filter((e) => e.from === current);
  return (
    <AppSection
      title="Probelauf"
      description="Tom Probe · Beispielnennung. Keine echte Nennung wird verändert, keine E-Mail verschickt und kein Platz reserviert."
    >
      <AppSelect
        label="Sicht im Probelauf"
        value={role}
        onChange={(e) => setRole(e.target.value)}
      >
        <option value="admin">Veranstaltungsleitung</option>
        <option value="member">Teammitglied</option>
      </AppSelect>
      <p>
        Beide Rollen benötigen zusätzlich die Berechtigung „Nennung bearbeiten“.
        Weitere Berechtigungen werden im echten Ablauf geprüft.
      </p>
      {selected && (
        <AppWorkflowPill label={selected.labels.de} color={selected.color} />
      )}
      <AppTextInput
        label="Begründung im Probelauf"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <AppActions>
        {edges.map((edge, index) => {
          const target = workflow.statuses.find(
            (s) => (s.id ?? s.key) === edge.to,
          );
          if (!target) return null;
          const blocked =
            !!edge.roles?.length &&
            !edge.roles.includes(role as 'admin' | 'member');
          return (
            <AppButton
              key={index}
              disabled={blocked || (edge.reasonRequired && !reason.trim())}
              onClick={() => {
                setHistory([...history, current, edge.to]);
                setReason('');
              }}
            >
              {target.labels.de}
              {edge.reasonRequired ? ' (mit Begründung)' : ''}
              {blocked ? ' (andere Rolle)' : ''}
            </AppButton>
          );
        })}
      </AppActions>
      {!edges.length && (
        <p>
          Dieser Status ist ein Endpunkt. Die Beispielnennung ist hier
          abgeschlossen.
        </p>
      )}
      <ol aria-label="Verlauf des Probelaufs">
        {history
          .filter((_, i) => i % 2 === 0)
          .concat(current)
          .map((id, i) => (
            <li key={i}>
              {workflow.statuses.find((s) => (s.id ?? s.key) === id)?.labels
                .de ?? id}
            </li>
          ))}
      </ol>
      <AppActions>
        <AppButton
          disabled={!history.length}
          onClick={() => {
            setHistory(history.slice(0, -2));
            setReason('');
          }}
        >
          Zurück
        </AppButton>
        <AppButton
          onClick={() => {
            setHistory([]);
            setReason('');
          }}
        >
          Von vorn
        </AppButton>
      </AppActions>
    </AppSection>
  );
}
