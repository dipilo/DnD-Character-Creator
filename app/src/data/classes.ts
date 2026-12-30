import type { Class } from '@/types/dnd';
import { baseClasses } from './baseClasses';
import { getImportedBucket, mergeCollectionsById } from './sourceHelpers';

const importedClasses = getImportedBucket('classes') as Class[];
export const classes = mergeCollectionsById(baseClasses, importedClasses);

export const getClassById = (id: string): Class | undefined => {
  return classes.find(c => c.id === id);
};

export const getSubclass = (classId: string, subclassId: string): import('@/types/dnd').Subclass | undefined => {
  const cls = getClassById(classId);
  return cls?.subclasses.find(s => s.id === subclassId);
};
