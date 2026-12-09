import { createContext, useContext } from 'react';
import { localDataApi, type DataApi } from '../lib/dataApi';

/** Which data layer the app uses: local storage by default, the API once signed in (AuthProvider). */
export const DataApiContext = createContext<DataApi>(localDataApi);

export function useDataApi(): DataApi {
  return useContext(DataApiContext);
}
