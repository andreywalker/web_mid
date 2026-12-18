import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guards';

// Pages are loaded on demand (smaller first download).
export const routes: Routes = [
  // guests
  { path: '', pathMatch: 'full', canActivate: [guestGuard], title: 'Profiles',
    loadComponent: () => import('./pages/welcome.page').then((m) => m.WelcomePage) },
  { path: 'login', canActivate: [guestGuard], title: 'Sign in · Profiles',
    loadComponent: () => import('./pages/login.page').then((m) => m.LoginPage) },
  { path: 'register', canActivate: [guestGuard], title: 'Sign up · Profiles',
    loadComponent: () => import('./pages/register.page').then((m) => m.RegisterPage) },
  // everyone (a shared card)
  { path: 'shared/:token', title: 'Shared profile · Profiles',
    loadComponent: () => import('./pages/shared-person.page').then((m) => m.SharedPersonPage) },
  // signed-in users
  {
    path: '',
    canActivateChild: [authGuard],
    children: [
      { path: 'people', title: 'People · Profiles',
        loadComponent: () => import('./pages/people.page').then((m) => m.PeoplePage) },
      { path: 'people/new', title: 'New person · Profiles',
        loadComponent: () => import('./pages/person-edit.page').then((m) => m.PersonEditPage) },
      { path: 'people/:id', title: 'Profile · Profiles',
        loadComponent: () => import('./pages/person-view.page').then((m) => m.PersonViewPage) },
      { path: 'people/:id/edit', title: 'Edit · Profiles',
        loadComponent: () => import('./pages/person-edit.page').then((m) => m.PersonEditPage) },
      { path: 'upcoming', title: 'Birthdays · Profiles',
        loadComponent: () => import('./pages/upcoming.page').then((m) => m.UpcomingPage) },
      { path: 'history', title: 'History · Profiles',
        loadComponent: () => import('./pages/history.page').then((m) => m.HistoryPage) },
      { path: 'settings', title: 'Settings · Profiles',
        loadComponent: () => import('./pages/settings.page').then((m) => m.SettingsPage) },
      { path: 'account', title: 'Account · Profiles',
        loadComponent: () => import('./pages/account.page').then((m) => m.AccountPage) },
    ],
  },
  { path: '**', title: 'Not found · Profiles',
    loadComponent: () => import('./pages/not-found.page').then((m) => m.NotFoundPage) },
];
