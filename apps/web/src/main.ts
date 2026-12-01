import { bootstrapApplication } from '@angular/platform-browser';
import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { InvestmentsApi } from './app/services/investments.service';
import { environment } from './environments/environment';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';

bootstrapApplication(AppComponent, {
  providers: [
    provideHttpClient(withInterceptors([(request, next) => {
      if (!environment.hosted || !request.url.startsWith(`${environment.apiUrl}/`)) return next(request);
      const api = inject(InvestmentsApi);
      return next(request).pipe(tap({ error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 401) api.clearSession();
      } }));
    }])),
    provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })),
  ],
})
  .catch((error: unknown) => console.error('Application startup failed', error));
