export const tableFor = (kind: string) => kind === 'case' ? 'requests' : 'outreach';
export const granted = (kind: string, record: string, audience: string) =>
  `EXISTS (SELECT 1 FROM consents c WHERE c.kind='${kind}' AND c.record_id=${record} AND c.audience=${audience} AND c.granted=1)`;
export const publicWhere = (kind: string) =>
  `r.verification='verified' AND r.publication='published' AND ${granted(kind,'r.id',"'public'")}`;
export const publicVersion = (kind: string) =>
  `v.id=(SELECT x.id FROM versions x WHERE x.kind='${kind}' AND x.record_id=r.id AND x.audience='public' AND x.approved_at IS NOT NULL AND x.validated_at IS NOT NULL AND x.withdrawn_at IS NULL ORDER BY x.validated_at DESC,x.rowid DESC LIMIT 1)`;
export const caseAssociationScopes = `
  SELECT m.account_id,m.association_id,m.school_id,NULL country,m.expires
  FROM mandates m JOIN association_schools a ON a.association_id=m.association_id AND a.school_id=m.school_id
  WHERE m.active=1 AND a.active=1
  UNION ALL
  SELECT m.account_id,m.association_id,NULL school_id,m.country,m.expires
  FROM association_country_mandates m WHERE m.active=1
`;

export function caseAssociationWhere(review=false, specificAssociation=false) {
  return `EXISTS (SELECT 1 FROM (${caseAssociationScopes}) m
    JOIN accounts account ON account.id=m.account_id AND account.active=1 AND account.temporary=0 AND account.role='association'
    JOIN parent_associations p ON p.id=m.association_id AND p.active=1
    WHERE m.account_id=? AND (m.expires IS NULL OR m.expires>?)
      AND (m.school_id=r.school_id OR m.country=e.country)
      ${specificAssociation?'AND p.id=?':''}
      AND (${granted('case','r.id',"'associations_all'")} OR
        (m.school_id=r.school_id AND ${granted('case','r.id',"'association:'||p.id")})))`
    + (review?` AND ${granted('case','r.id',"'ape_review'")} AND r.verification IN ('pending','incomplete')`:'');
}
export function sharedWhere(kind: string, role: string) {
  const consent = (audience: string) => granted(kind,'r.id',audience);
  if(kind==='case'&&role==='association') return `r.verification='verified' AND ${caseAssociationWhere()}`;
  const associationConsent = `(m.school_id=r.school_id AND ${consent("'association:'||m.association_id")})`;
  const rule = role === 'association'
    ? `EXISTS (SELECT 1 FROM mandates m JOIN accounts account ON account.id=m.account_id AND account.active=1 AND account.temporary=0 JOIN association_schools a ON a.association_id=m.association_id AND a.school_id=m.school_id JOIN parent_associations p ON p.id=m.association_id WHERE m.account_id=? AND m.active=1 AND a.active=1 AND p.active=1 AND (m.expires IS NULL OR m.expires>?) AND ${associationConsent})`
    : `EXISTS (SELECT 1 FROM observers o JOIN accounts account ON account.id=o.account_id AND account.active=1 AND account.temporary=0 JOIN observer_scopes s ON s.account_id=o.account_id WHERE o.account_id=? AND o.result='verified' AND o.active=1 AND (o.expires IS NULL OR o.expires>?) AND ((s.kind='country' AND s.value=e.country) OR (s.kind='school' AND s.value=r.school_id) OR (s.kind='${kind}' AND s.value=r.id)) AND ${consent('o.category')})`;
  return `r.verification='verified' AND ${rule}`;
}
