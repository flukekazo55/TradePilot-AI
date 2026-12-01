import type { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  { path: 'home', title: 'หน้าแรก · TradePilot AI', loadComponent: () => import('./pages/home/home.component').then(module => module.HomeComponent) },
  { path: 'learn', title: 'เริ่มต้น · TradePilot AI', loadComponent: () => import('./pages/learn/learn.component').then(module => module.LearnComponent) },
  { path: 'watchlist', title: 'Watchlist · TradePilot AI', loadComponent: () => import('./pages/watchlist/watchlist.component').then(module => module.WatchlistComponent) },
  { path: 'symbols/:symbol', title: 'Symbol detail · TradePilot AI', loadComponent: () => import('./pages/symbol-detail/symbol-detail.component').then(module => module.SymbolDetailComponent) },
  {
    path: 'investing',
    title: 'Personal investing · TradePilot AI',
    loadComponent: () => import('./pages/investments/investment-shell.component').then(module => module.InvestmentShellComponent),
    children: [
      { path: '', pathMatch: 'full', data: { dashboard: true }, loadComponent: () => import('./pages/investments/portfolio.component').then(module => module.PortfolioComponent) },
      { path: 'funds', title: 'Thai funds · TradePilot AI', loadComponent: () => import('./pages/investments/funds.component').then(module => module.FundsComponent) },
      { path: 'compare', title: 'Fund comparison · TradePilot AI', data: { compare: true }, loadComponent: () => import('./pages/investments/funds.component').then(module => module.FundsComponent) },
      { path: 'risk', title: 'Risk assessment · TradePilot AI', loadComponent: () => import('./pages/investments/risk.component').then(module => module.RiskComponent) },
      { path: 'dca', title: 'DCA planner · TradePilot AI', loadComponent: () => import('./pages/investments/dca.component').then(module => module.DcaComponent) },
      { path: 'research', title: 'Investment research · TradePilot AI', loadComponent: () => import('./pages/investments/research.component').then(module => module.ResearchComponent) },
      { path: 'portfolio', title: 'Portfolio · TradePilot AI', loadComponent: () => import('./pages/investments/portfolio.component').then(module => module.PortfolioComponent) },
      { path: 'settings', title: 'Settings · TradePilot AI', loadComponent: () => import('./pages/investments/investment-settings.component').then(module => module.InvestmentSettingsComponent) },
    ],
  },
  { path: '**', redirectTo: 'home' },
];
