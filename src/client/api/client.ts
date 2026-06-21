import axios from 'axios';

export const api = axios.create({
  baseURL: '/api/v1',
  withCredentials: true,
  headers: { 'content-type': 'application/json' },
});

export function setAdministrativeScope(userId: string | null) {
  if (userId) api.defaults.headers.common['X-Act-As-User-Id'] = userId;
  else delete api.defaults.headers.common['X-Act-As-User-Id'];
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && window.location.pathname !== '/login') {
      window.location.assign('/login');
    }
    return Promise.reject(error);
  },
);

export function dataOf<T>(response: { data: { data: T } }): T {
  return response.data.data;
}
