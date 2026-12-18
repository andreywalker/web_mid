import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Group } from '../models';

@Injectable({ providedIn: 'root' })
export class GroupsService {
  private http = inject(HttpClient);
  private url = '/api/groups';

  list(): Observable<Group[]> {
    return this.http.get<Group[]>(this.url);
  }

  create(name: string): Observable<Group> {
    return this.http.post<Group>(this.url, { name });
  }

  rename(id: string, name: string): Observable<Group> {
    return this.http.patch<Group>(`${this.url}/${id}`, { name });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }
}
