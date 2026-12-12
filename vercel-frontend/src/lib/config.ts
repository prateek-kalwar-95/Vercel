export const API_BASE =
  (process.env.REACT_APP_API_URL || 'http://localhost:3000').replace(/\/+$/, '');

const DEPLOY_PROTOCOL = process.env.REACT_APP_DEPLOY_PROTOCOL || 'http';
const DEPLOY_DOMAIN = process.env.REACT_APP_DEPLOY_DOMAIN || 'localhost:3001';

export function getDeploymentUrl(id: string): string {
  return `${DEPLOY_PROTOCOL}://${id}.${DEPLOY_DOMAIN}`;
}
