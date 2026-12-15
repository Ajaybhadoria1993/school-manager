/** The School bus box of a teacher or a staff member being added: the same box a student has, with the school's routes read for people. */
import React from 'react';
import { SchoolBusFields } from '@/features/students/ui/SchoolBusFields';
import { personBusApi } from '../api';

const SOURCE = { key: 'person-bus', load: personBusApi.choices };

export function PersonBusFields(props: {
  on: boolean;
  routeId: string;
  error?: string | null;
  onChange: (next: { on: boolean; routeId: string }) => void;
}) {
  return <SchoolBusFields {...props} source={SOURCE} />;
}
