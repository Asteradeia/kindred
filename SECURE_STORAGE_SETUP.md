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

## Revoke older download links

Images uploaded before this change may already have long-lived download tokens.
Those links bypass Firebase Storage Rules while their token remains valid.
Revoke the old download URLs for profile, portfolio, and post images in the
Firebase Console. After revocation, the app can still read those objects using
the authenticated Storage SDK when the relevant Storage Rules permit access.

Firebase documents browser CORS setup and revoking download URLs in its
Cloud Storage for Firebase documentation.
