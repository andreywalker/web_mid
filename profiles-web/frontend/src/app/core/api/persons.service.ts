import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Page, Person, PersonInput, PersonQuery } from '../models';

@Injectable({ providedIn: 'root' })
export class PersonsService {
  private http = inject(HttpClient);
  private url = '/api/persons';

  list(query: PersonQuery): Observable<Page<Person>> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') params = params.set(key, String(value));
    }
    return this.http.get<Page<Person>>(this.url, { params });
  }

  upcoming(days = 30): Observable<Person[]> {
    return this.http.get<Person[]>(`${this.url}/upcoming`, { params: { days } });
  }

  get(id: string): Observable<Person> {
    return this.http.get<Person>(`${this.url}/${id}`);
  }

  create(input: PersonInput): Observable<Person> {
    return this.http.post<Person>(this.url, input);
  }

  update(id: string, input: PersonInput): Observable<Person> {
    return this.http.put<Person>(`${this.url}/${id}`, input);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }

  share(id: string): Observable<{ token: string }> {
    return this.http.post<{ token: string }>(`${this.url}/${id}/share`, {});
  }

  unshare(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}/share`);
  }
}
