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
  return entityMetadata
    ? typeof entityMetadata.treeType !== 'undefined'
    : isDeclaredAsTree(entity);
}

function isDeclaredAsTree(entity: EntityClassOrSchema): boolean {
  if (entity instanceof EntitySchema) {
    return !!entity.options.trees?.length;
  }
  const { inheritances, tables, trees } = getMetadataArgsStorage();
  const isChildEntity = tables.some(
    (table) => table.target === entity && table.type === 'entity-child',
  );
  const root = isChildEntity
    ? inheritances.find(
        ({ target }) =>
          typeof target === 'function' && entity.prototype instanceof target,
      )?.target
    : undefined;
  return trees.some(({ target }) => target === entity || target === root);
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
