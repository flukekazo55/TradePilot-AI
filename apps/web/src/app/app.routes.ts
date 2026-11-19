import type { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  { path: 'home', title: 'หน้าแรก · TradePilot AI', loadComponent: () => import('./pages/home/home.component').then(module => module.HomeComponent) },
  { path: 'learn', title: 'เริ่มต้น · TradePilot AI', loadComponent: () => import('./pages/learn/learn.component').then(module => module.LearnComponent) },
  { path: 'watchlist', title: 'Watchlist · TradePilot AI', loadComponent: () => import('./pages/watchlist/watchlist.component').then(module => module.WatchlistComponent) },
  { path: 'symbols/:symbol', title: 'Symbol detail · TradePilot AI', loadComponent: () => import('./pages/symbol-detail/symbol-detail.component').then(module => module.SymbolDetailComponent) },
  { path: '**', redirectTo: 'home' },
];
