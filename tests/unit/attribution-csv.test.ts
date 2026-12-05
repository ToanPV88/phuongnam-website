import { describe, expect, it } from 'vitest';
import { sanitizeAttribution, classifyChannel } from '../../src/lib/attribution';
import { csvCell, toCsv } from '../../worker/csv';

describe('attribution', () => {
  it('loại bỏ PII trong UTM', () => {
    const a = sanitizeAttribution({ utm_source: 'abc@gmail.com', utm_medium: 'cpc', utm_campaign: '0912345678', landing_path: '/x?phone=0912' });
    expect(a.utm_source).toBeNull();
    expect(a.utm_campaign).toBeNull();
    expect(a.landing_path).toBe('/x');
    expect(a.acquisition_channel).toBe('paid_search');
  });
  it('phân loại kênh', () => {
    expect(classifyChannel({ utm_source: null, utm_medium: null, referrer_host: 'www.google.com' })).toBe('organic_search');
    expect(classifyChannel({ utm_source: null, utm_medium: null, referrer_host: 'l.facebook.com' })).toBe('social');
    expect(classifyChannel({ utm_source: null, utm_medium: null, referrer_host: null })).toBe('direct_unknown');
    expect(classifyChannel({ utm_source: 'zalo', utm_medium: 'social', referrer_host: null })).toBe('social');
    expect(classifyChannel({ utm_source: null, utm_medium: null, referrer_host: null, has_click_id: true })).toBe('paid_search');
    expect(classifyChannel({ utm_source: null, utm_medium: null, referrer_host: 'doitac.vn' })).toBe('referral');
  });
  it('bỏ referrer là chính site', () => {
    expect(sanitizeAttribution({ referrer_host: 'example.vn' }, 'example.vn').acquisition_channel).toBe('direct_unknown');
  });
});

describe('T09 CSV formula injection', () => {
  it.each(['=HYPERLINK("x")', '+1+1', '-2', '@SUM(A1)', '\tcmd'])('vô hiệu %s', (v) => expect(csvCell(v).replace(/^"/, '')).toMatch(/^'/));
  it('escape dấu phẩy, nháy, xuống dòng', () => {
    expect(csvCell('a,"b"\nc')).toBe('"a,""b""\nc"');
    expect(toCsv(['a'], [{ a: 'x' }])).toBe('﻿a\r\nx\r\n');
  });
});
