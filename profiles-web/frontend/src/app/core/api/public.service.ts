import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { SharedPerson } from '../models';

/** Guest endpoints: no sign-in needed. */
@Injectable({ providedIn: 'root' })
export class PublicService {
  private http = inject(HttpClient);

  shared(token: string): Observable<SharedPerson> {
    return this.http.get<SharedPerson>(`/api/public/shared/${token}`);
  }

  photoUrl(token: string): string {
    return `/api/public/shared/${token}/photo`;
  }
}
