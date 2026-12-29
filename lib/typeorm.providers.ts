import { Provider } from '@nestjs/common';
import { DataSource, EntitySchema, getMetadataArgsStorage } from 'typeorm';
import {
  getDataSourceToken,
  getRepositoryToken,
} from './common/typeorm.utils.js';
import { DataSourceRef } from './interfaces/data-source-ref.type.js';
import { EntityClassOrSchema } from './interfaces/entity-class-or-schema.type.js';

function isTreeEntity(
  entity: EntityClassOrSchema,
  dataSource: DataSource,
): boolean {
  const target =
    entity instanceof EntitySchema
      ? (entity.options.target ?? entity.options.name)
      : entity;
  const entityMetadata = dataSource.entityMetadatas.find(
    (meta) => meta.target === target,
  );
  // Entity metadata is only built by `DataSource#initialize()`, so with
  // `manualInitialization` the entity's own declaration is all there is.
  return entityMetadata
    ? typeof entityMetadata.treeType !== 'undefined'
    : isDeclaredAsTree(entity);
}

function isDeclaredAsTree(entity: EntityClassOrSchema): boolean {
  if (entity instanceof EntitySchema) {
    return !!entity.options.trees?.length;
  }
  const { tables, trees } = getMetadataArgsStorage();
  if (trees.some((tree) => tree.target === entity)) {
    return true;
  }
  // A single table inheritance child shares the tree of its parent entity
  const isChildEntity = tables.some(
    (table) => table.target === entity && table.type === 'entity-child',
  );
  return isChildEntity && isDeclaredAsTree(Object.getPrototypeOf(entity));
}

export function createTypeOrmProviders(
  entities?: EntityClassOrSchema[],
  dataSource?: DataSourceRef,
): Provider[] {
  return (entities || []).map((entity) => ({
    provide: getRepositoryToken(entity, dataSource),
    useFactory: (dataSource: DataSource) => {
      if (dataSource.options.type === 'mongodb') {
        return dataSource.getMongoRepository(entity);
      }
      return isTreeEntity(entity, dataSource)
        ? dataSource.getTreeRepository(entity)
        : dataSource.getRepository(entity);
    },
    inject: [getDataSourceToken(dataSource)],
    /**
     * Extra property to workaround dynamic modules serialisation issue
     * that occurs when "TypeOrm#forFeature()" method is called with the same number
     * of arguments and all entities share the same class names.
     */
    targetEntitySchema: getMetadataArgsStorage().tables.find(
      (item) => item.target === entity,
    ),
  }));
}
