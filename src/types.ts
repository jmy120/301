export type Severity = 'error' | 'warning';

export interface Issue {
  stage: 'parse';
  code: 'INVALID_XML' | 'DUPLICATE_ID' | 'DANGLING_REFERENCE' | 'MISSING_NAME' | 'UNSUPPORTED_ROOT' | 'UNKNOWN_METACLASS' | 'INVALID_VIEW';
  severity: Severity;
  message: string;
  xpath: string;
  elementId?: string;
  referenceId?: string;
  diagramId?: string;
  viewId?: string;
}

export interface ModelElement {
  id: string;
  metaClass: string;
  name?: string;
  qualifiedName?: string;
  ownerId?: string;
  childrenIds: string[];
  stereotypes: string[];
  attributes: Record<string, string>;
  /** XML feature name/path -> local IDs or original external URI tokens. */
  references?: Record<string, string[]>;
  /** XML feature name/path -> ordered text values, without lexical coercion. */
  textValues?: Record<string, string[]>;
  sourceXPath: string;
}

export interface Relation extends ModelElement {
  /** AssociationClass retains its classifier features here alongside association endpoints. */
  /** Whether this is a UML/SysML relation or an edge reconstructed from a diagram. */
  relationOrigin: 'semantic' | 'diagram';
  kind: string;
  sourceId?: string;
  targetId?: string;
  endIds: string[];
  /** Connector/association end role IDs when serialized separately from ends. */
  roleIds?: string[];
  sourceIds?: string[];
  targetIds?: string[];
  /** Locally resolved lifelines covered by Message endpoint occurrences. */
  sourceLifelineIds?: string[];
  targetLifelineIds?: string[];
  direction?: string;
}

export interface Diagram extends ModelElement {
  type: string;
  rootViewId?: string;
  imageRef?: string;
  viewIds: string[];
}

export interface View {
  id: string;
  diagramId: string;
  modelElementId?: string;
  sourceViewId?: string;
  targetViewId?: string;
  /** Collection containing modelElementId when the reference is available. */
  modelElementScope?: 'element' | 'relation' | 'diagram' | 'external' | 'unresolved';
  /** A drawable node/edge, or a structural record describing the diagram itself. */
  presentationKind: 'graphic' | 'diagram-structure';
  kind: string;
  bounds?: string;
  waypoints?: string;
  label?: string;
  style: Record<string, string>;
  sourceXPath: string;
}

export interface ExtensionNode {
  id?: string;
  tag: string;
  metaClass: string;
  attributes: Record<string, string>;
  references?: Record<string, string[]>;
  textValues?: Record<string, string[]>;
  sourceXPath: string;
}

export interface ParsedModel {
  schemaVersion: '1.2.0';
  id: string;
  source: { fileName: string; encoding: string; xmiVersion?: string; productVersion?: string };
  elements: ModelElement[];
  relations: Relation[];
  diagrams: Diagram[];
  views: View[];
  extensions?: ExtensionNode[];
  indexes?: Indexes;
  issues: Issue[];
  statistics: { elements: number; relations: number; diagrams: number; views: number; danglingReferences: number; duplicateIds: number };
}

export interface Indexes {
  /** Exported XML IDs grouped by MagicDraw filePart name. */
  idsByFilePart: Record<string, string[]>;
  /** References outside the imported model; these are not local dangling references. */
  externalReferences: Array<{ href: string; file?: string; id: string }>;
  /** URI-qualified bindings; fragment IDs alone never identify library objects. */
  resourceBindings?: ResourceBinding[];
  /** Only resources reached from the main model, isolated from its statistics. */
  resourceModels?: ResourceModel[];
}

export interface ResourceBinding {
  href: string;
  sourceFilePart?: string;
  file: string;
  id: string;
  status: 'resolved' | 'missing-resource' | 'missing-object' | 'ambiguous' | 'unsupported-object' | 'invalid-resource';
  candidates: string[];
  target?: { filePart: string; id: string; collection: 'element' | 'relation' | 'diagram' };
}

export interface ResourceModel {
  filePart: string;
  elements: ModelElement[];
  relations: Relation[];
  diagrams: Diagram[];
  views: View[];
  extensions?: ExtensionNode[];
  issues: Issue[];
}
