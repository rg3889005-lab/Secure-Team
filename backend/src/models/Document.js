'use strict';

const mongoose = require('mongoose');

const versionSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    title: { type: String, required: true },
    content: { type: String, default: '' },
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    savedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
    title: {
      type: String,
      required: [true, 'Document title is required'],
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    content: { type: String, default: '', maxlength: 200000 },
    folder: { type: String, trim: true, default: 'General', maxlength: 80 },
    tags: [{ type: String, trim: true, maxlength: 40 }],
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lastEditedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    collaborators: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    visibility: { type: String, enum: ['private', 'project', 'organization'], default: 'private' },
    version: { type: Number, default: 1 },
    versions: { type: [versionSchema], default: [] },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

documentSchema.index({ author: 1, updatedAt: -1 });
documentSchema.index({ project: 1, updatedAt: -1 });
documentSchema.index({ title: 'text', content: 'text' });

module.exports = mongoose.model('Document', documentSchema);
