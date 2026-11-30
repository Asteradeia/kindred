# Secure image delivery setup

The app now stores new profile and post images as Storage paths and loads them
through the Firebase Storage SDK, so Storage Rules can check the current user
and follow relationship.

## Configure browser downloads

Firebase requires bucket CORS before browser `getBlob()` downloads work. Apply
the included configuration to the Firebase Storage bucket:

```sh
gsutil cors set storage.cors.json gs://<your-firebase-storage-bucket>
```

The bucket name is available in Firebase project settings under Storage.

## Migrate older download links safely

Images uploaded before this change may already have long-lived download tokens.
Those links bypass Firebase Storage Rules while their token remains valid.
New profile, portfolio, and post uploads store Storage object paths and use the
authenticated Storage SDK for reads. Profile updates may keep an unchanged
legacy HTTPS URL so existing records are not silently rewritten; changing an
image requires a path under that creator's `users/{uid}/profile/` folder.

Before revoking any existing tokens:

1. Export or otherwise inventory profile, portfolio, and post image fields and
   list the corresponding Storage objects.
2. Match each legacy URL to its bucket and object path. If the object is outside
   the path allowed by the current rules, copy it to the creator's protected
   folder and update the Firestore field to the new object path.
3. Verify that owners and approved followers can load the images through the
   Storage SDK, and that unauthorized users are denied.
4. Revoke the old download tokens only after those checks pass. This removes
   the public-token bypass while avoiding broken image references.

This repository does not contain production Firestore or Storage data, so the
inventory and token revocation must be completed against the Firebase project
before private media is considered fully secured.

Firebase documents browser CORS setup and revoking download URLs in its
Cloud Storage for Firebase documentation.
