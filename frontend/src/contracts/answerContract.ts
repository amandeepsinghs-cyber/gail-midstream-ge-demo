export type PersonaId =
  | 'director_marketing'
  | 'lng_portfolio_head'
  | 'control_room_engineer';

export type LanguageCode = 'en' | 'hi' | 'hi-en';

export interface KpiTile {
  label: string;
  value: string;
  delta?: string;
  tone: 'neutral' | 'good' | 'warn' | 'danger';
  source_tag: 'gail' | 'market' | 'joined';
}

export interface AnswerContract {
  screen_id: string;
  title: string;
  subtitle: string;
  spoken_summary: string;
  markdown_body: string;
  kpis: KpiTile[];
  charts: Record<string, unknown>[];
  sources: string[];
  data_note: string;
  follow_ups: string[];
  rbac_masked_fields: string[];
  extra: Record<string, unknown>;
}

export interface WhatIfParams {
  risk_limit_inr_crore: number;
  budget_usd_mmbtu: number;
  lead_time_days: number;
  qatar_restart_month: 'none' | '2027-01' | '2027-02';
}
